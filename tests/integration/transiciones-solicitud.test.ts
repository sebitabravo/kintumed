import { afterAll, beforeAll, expect, test } from "vitest";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    await limpiar();
  } finally {
    await pool.end();
  }
});

async function iniciarTransaccion(): Promise<import("pg").PoolClient> {
  const client = await pool.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL ROLE authenticated");
  await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users.operadora]);
  return client;
}

async function savepoint(client: import("pg").PoolClient): Promise<void> {
  await client.query("SAVEPOINT transition_attempt");
}

test("rejects an unlisted transition with transicion_invalida", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    let error: { code?: string; message?: string } | undefined;
    await savepoint(client);
    try {
      await client.query("UPDATE public.solicitud_traslado SET estado = 'despachada' WHERE id = $1", [
        fixtures.requestIds[0],
      ]);
    } catch (caught) {
      error = caught as { code?: string; message?: string };
    }
    await client.query("ROLLBACK TO SAVEPOINT transition_attempt");

    expect(error).toMatchObject({ code: "P0001", message: "transicion_invalida" });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("allows en_gestion_cama and inserts exactly one event with the actor", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const before = await client.query("SELECT count(*)::int AS total FROM public.evento");
    await client.query("UPDATE public.solicitud_traslado SET estado = 'en_gestion_cama' WHERE id = $1", [
      fixtures.requestIds[0],
    ]);
    await client.query("RESET ROLE");
    const events = await client.query(
      `SELECT agregado, agregado_id, tipo, estado_anterior, estado_nuevo, actor_id,
              origen, ocurrido_en = recibido_en AS timestamps_coinciden
       FROM public.evento WHERE agregado_id = $1`,
      [fixtures.requestIds[0]],
    );
    const after = await client.query("SELECT count(*)::int AS total FROM public.evento");

    expect(Number(after.rows[0].total) - Number(before.rows[0].total)).toBe(1);
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]).toMatchObject({
      agregado: "solicitud",
      agregado_id: fixtures.requestIds[0],
      tipo: "evaluar",
      estado_anterior: "registrada",
      estado_nuevo: "en_gestion_cama",
      actor_id: fixtures.users.operadora,
      origen: "web",
      timestamps_coinciden: true,
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects direct scheduling for a key that requires a bed", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    let error: { code?: string; message?: string } | undefined;
    await savepoint(client);
    try {
      await client.query("UPDATE public.solicitud_traslado SET estado = 'programada' WHERE id = $1", [
        fixtures.requestIds[0],
      ]);
    } catch (caught) {
      error = caught as { code?: string; message?: string };
    }
    await client.query("ROLLBACK TO SAVEPOINT transition_attempt");

    expect(error).toMatchObject({ code: "P0001", message: "transicion_invalida" });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rejects suspension without a reason", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await client.query("UPDATE public.solicitud_traslado SET estado = 'en_gestion_cama' WHERE id = $1", [
      fixtures.requestIds[0],
    ]);
    let error: { code?: string; constraint?: string } | undefined;
    await savepoint(client);
    try {
      await client.query("UPDATE public.solicitud_traslado SET estado = 'suspendida' WHERE id = $1", [
        fixtures.requestIds[0],
      ]);
    } catch (caught) {
      error = caught as { code?: string; constraint?: string };
    }
    await client.query("ROLLBACK TO SAVEPOINT transition_attempt");

    expect(error).toMatchObject({ code: "23514", constraint: "solicitud_traslado_suspension_requiere_motivo" });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("does not insert an event when the state is unchanged", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const before = await client.query("SELECT count(*)::int AS total FROM public.evento");
    await client.query("UPDATE public.solicitud_traslado SET estado = 'registrada' WHERE id = $1", [
      fixtures.requestIds[0],
    ]);
    const after = await client.query("SELECT count(*)::int AS total FROM public.evento");

    expect(Number(after.rows[0].total)).toBe(Number(before.rows[0].total));
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
