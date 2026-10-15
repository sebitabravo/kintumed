import { afterAll, beforeAll, expect, test } from "vitest";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

const eventoId = "00000000-0000-4000-8000-000000000501";
const agregadoId = "00000000-0000-4000-8000-000000000502";
const ocurridoEn = "2026-01-01T12:00:00.000Z";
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
  return client;
}

async function insertarEvento(client: import("pg").PoolClient): Promise<void> {
  await client.query(
    `INSERT INTO public.evento
      (id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo, actor_id, origen,
       ocurrido_en, recibido_en)
     VALUES ($1, 'solicitud_traslado', $2, 'estado_cambiado', 'registrada', 'despachada',
       $3, 'online', $4, $4)`,
    [eventoId, agregadoId, fixtures.users.operadora, ocurridoEn],
  );
}

test("UPDATE rejects the mutation and audits the attempt", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await insertarEvento(client);
    const update = await client.query("UPDATE public.evento SET tipo = 'modificado' WHERE id = $1", [eventoId]);
    const evento = await client.query("SELECT tipo FROM public.evento WHERE id = $1", [eventoId]);
    const auditoria = await client.query(
      `SELECT accion, recurso, resultado FROM public.auditoria_acceso
       WHERE recurso = $1`,
      [`evento:${eventoId}`],
    );

    expect(update.rowCount).toBe(0);
    expect(evento.rows).toEqual([{ tipo: "estado_cambiado" }]);
    expect(auditoria.rows).toEqual([
      { accion: "evento_update", recurso: `evento:${eventoId}`, resultado: "rechazo" },
    ]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("DELETE rejects the mutation and audits the attempt", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await insertarEvento(client);
    const deletion = await client.query("DELETE FROM public.evento WHERE id = $1", [eventoId]);
    const evento = await client.query("SELECT id FROM public.evento WHERE id = $1", [eventoId]);
    const auditoria = await client.query(
      `SELECT accion, recurso, resultado FROM public.auditoria_acceso
       WHERE recurso = $1`,
      [`evento:${eventoId}`],
    );

    expect(deletion.rowCount).toBe(0);
    expect(evento.rows).toEqual([{ id: eventoId }]);
    expect(auditoria.rows).toEqual([
      { accion: "evento_delete", recurso: `evento:${eventoId}`, resultado: "rechazo" },
    ]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("INSERT remains allowed for a new event", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const result = await client.query(
      `INSERT INTO public.evento
        (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
       VALUES ($1, 'solicitud_traslado', $2, 'creado', $3, 'online', $4, $4)`,
      [eventoId, agregadoId, fixtures.users.operadora, ocurridoEn],
    );
    expect(result.rowCount).toBe(1);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("authenticated admin UPDATE and DELETE reach the trigger: rejected and audited", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await insertarEvento(client);
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users.admin]);
    const update = await client.query("UPDATE public.evento SET tipo = 'modificado' WHERE id = $1", [eventoId]);
    const deletion = await client.query("DELETE FROM public.evento WHERE id = $1", [eventoId]);
    await client.query("RESET ROLE");
    const evento = await client.query("SELECT tipo FROM public.evento WHERE id = $1", [eventoId]);
    const auditoria = await client.query(
      `SELECT accion, resultado, usuario_id FROM public.auditoria_acceso
       WHERE recurso = $1 ORDER BY id`,
      [`evento:${eventoId}`],
    );

    expect(update.rowCount).toBe(0);
    expect(deletion.rowCount).toBe(0);
    expect(evento.rows).toEqual([{ tipo: "estado_cambiado" }]);
    expect(auditoria.rows).toEqual([
      { accion: "evento_update", resultado: "rechazo", usuario_id: fixtures.users.admin },
      { accion: "evento_delete", resultado: "rechazo", usuario_id: fixtures.users.admin },
    ]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("the append-only triggers stay enabled for evento", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const triggers = await client.query(
      `SELECT tgname, tgenabled FROM pg_trigger
       WHERE tgrelid = 'public.evento'::regclass
         AND tgname IN ('evento_rechazar_update', 'evento_rechazar_delete', 'evento_rechazar_truncate')
       ORDER BY tgname`,
    );

    expect(triggers.rows).toEqual([
      { tgname: "evento_rechazar_delete", tgenabled: "O" },
      { tgname: "evento_rechazar_truncate", tgenabled: "O" },
      { tgname: "evento_rechazar_update", tgenabled: "O" },
    ]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("TRUNCATE CASCADE on evento is rejected by the append-only trigger", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await insertarEvento(client);
    await client.query("SAVEPOINT truncate_attempt");
    let code: string | undefined;
    try {
      await client.query("TRUNCATE public.evento CASCADE");
    } catch (error) {
      code = (error as { code?: string }).code;
    }
    await client.query("ROLLBACK TO SAVEPOINT truncate_attempt");

    const evento = await client.query("SELECT id FROM public.evento WHERE id = $1", [eventoId]);
    expect(code).toBe("42501");
    expect(evento.rows).toEqual([{ id: eventoId }]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
