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

async function suspenderSolicitudFixture(client: import("pg").PoolClient, requestId: string): Promise<void> {
  await client.query("UPDATE public.solicitud_traslado SET estado = 'en_gestion_cama' WHERE id = $1", [requestId]);
  await client.query("RESET ROLE");
  await client.query("UPDATE public.solicitud_traslado SET motivo_suspension_id = 30001 WHERE id = $1", [requestId]);
  await client.query("SET LOCAL ROLE authenticated");
  await client.query(
    "UPDATE public.solicitud_traslado SET estado = 'suspendida' WHERE id = $1",
    [requestId],
  );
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

test("rejects reopening a suspended origin with transicion_invalida", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const originId = fixtures.requestIds[0];
    await suspenderSolicitudFixture(client, originId);
    let error: { code?: string; message?: string } | undefined;
    await savepoint(client);
    try {
      await client.query("UPDATE public.solicitud_traslado SET estado = 'registrada' WHERE id = $1", [originId]);
    } catch (caught) {
      error = caught as { code?: string; message?: string };
    }
    await client.query("ROLLBACK TO SAVEPOINT transition_attempt");
    const origin = await client.query("SELECT estado FROM public.solicitud_traslado WHERE id = $1", [originId]);

    expect(error).toMatchObject({ code: "P0001", message: "transicion_invalida" });
    expect(origin.rows[0]?.estado).toBe("suspendida");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("allows a new registered request linked to a suspended origin", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const originId = fixtures.requestIds[0];
    await suspenderSolicitudFixture(client, originId);
    await client.query("RESET ROLE");
    const inserted = await client.query(
      `INSERT INTO public.solicitud_traslado
        (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
         paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, solicitud_origen_id,
         observaciones, creada_en)
       SELECT $1, $2, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
              paciente_id, destino_solicitado_id, tipo_movil_req_id, 'registrada', id,
              observaciones, creada_en
       FROM public.solicitud_traslado WHERE id = $3
       RETURNING estado, solicitud_origen_id`,
      ["00000000-0000-4000-8000-000000000103", 4999, originId],
    );
    await client.query("SET LOCAL ROLE authenticated");

    expect(inserted.rows).toEqual([{ estado: "registrada", solicitud_origen_id: originId }]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("allows en_gestion_cama and inserts exactly one event with the actor", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await client.query("RESET ROLE");
    const before = await client.query("SELECT count(*)::int AS total FROM public.evento");
    await client.query("SET LOCAL ROLE authenticated");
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
      agregado: "solicitud_traslado",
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
