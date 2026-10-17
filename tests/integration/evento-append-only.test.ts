import { afterAll, beforeAll, expect, test, vi } from "vitest";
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
  try {
    await client.query("BEGIN");
    return client;
  } catch (error) {
    client.release();
    throw error;
  }
}

async function terminarTransaccion(client: import("pg").PoolClient): Promise<void> {
  try {
    await client.query("ROLLBACK");
  } finally {
    client.release();
  }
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

async function snapshotEvento(client: import("pg").PoolClient) {
  const result = await client.query(
    `SELECT count(*)::int AS cantidad,
       md5(coalesce(string_agg(to_jsonb(e)::text, '' ORDER BY e.id), '')) AS hash
     FROM public.evento e`,
  );
  return result.rows[0] as { cantidad: number; hash: string };
}

async function cantidadAuditoria(
  client: import("pg").PoolClient,
  accion: "evento_update" | "evento_delete",
  usuarioId: string | null,
): Promise<number> {
  const result = await client.query(
    `SELECT count(*)::int AS cantidad FROM public.auditoria_acceso
     WHERE accion = $1 AND recurso = 'evento' AND resultado = 'rechazo'
       AND usuario_id IS NOT DISTINCT FROM $2::uuid`,
    [accion, usuarioId],
  );
  return result.rows[0].cantidad as number;
}

test("UPDATE rejects the mutation and audits the attempt", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await insertarEvento(client);
    const auditoriaAntes = await cantidadAuditoria(client, "evento_update", null);
    const update = await client.query("UPDATE public.evento SET tipo = 'modificado' WHERE id = $1", [eventoId]);
    const evento = await client.query("SELECT tipo FROM public.evento WHERE id = $1", [eventoId]);
    const auditoriaDespues = await cantidadAuditoria(client, "evento_update", null);

    expect(update.rowCount).toBe(0);
    expect(evento.rows).toEqual([{ tipo: "estado_cambiado" }]);
    expect(auditoriaDespues).toBe(auditoriaAntes + 1);
  } finally {
    await terminarTransaccion(client);
  }
});

test("DELETE rejects the mutation and audits the attempt", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await insertarEvento(client);
    const auditoriaAntes = await cantidadAuditoria(client, "evento_delete", null);
    const deletion = await client.query("DELETE FROM public.evento WHERE id = $1", [eventoId]);
    const evento = await client.query("SELECT id FROM public.evento WHERE id = $1", [eventoId]);
    const auditoriaDespues = await cantidadAuditoria(client, "evento_delete", null);

    expect(deletion.rowCount).toBe(0);
    expect(evento.rows).toEqual([{ id: eventoId }]);
    expect(auditoriaDespues).toBe(auditoriaAntes + 1);
  } finally {
    await terminarTransaccion(client);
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
    await terminarTransaccion(client);
  }
});

test("authenticated admin UPDATE and DELETE reach the trigger: rejected and audited", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await insertarEvento(client);
    const eventoAntes = await snapshotEvento(client);
    const auditoriaUpdateAntes = await cantidadAuditoria(client, "evento_update", fixtures.users.admin);
    const auditoriaDeleteAntes = await cantidadAuditoria(client, "evento_delete", fixtures.users.admin);
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users.admin]);
    const update = await client.query("UPDATE public.evento SET tipo = 'modificado' WHERE id = $1", [eventoId]);
    const deletion = await client.query("DELETE FROM public.evento WHERE id = $1", [eventoId]);
    await client.query("RESET ROLE");
    const eventoDespues = await snapshotEvento(client);
    const evento = await client.query("SELECT tipo FROM public.evento WHERE id = $1", [eventoId]);
    const auditoriaUpdateDespues = await cantidadAuditoria(client, "evento_update", fixtures.users.admin);
    const auditoriaDeleteDespues = await cantidadAuditoria(client, "evento_delete", fixtures.users.admin);

    expect(update.rowCount).toBe(0);
    expect(deletion.rowCount).toBe(0);
    expect(eventoDespues).toEqual(eventoAntes);
    expect(evento.rows).toEqual([{ tipo: "estado_cambiado" }]);
    expect(auditoriaUpdateDespues).toBe(auditoriaUpdateAntes + 1);
    expect(auditoriaDeleteDespues).toBe(auditoriaDeleteAntes + 1);
  } finally {
    await terminarTransaccion(client);
  }
});

test("tripulacion UPDATE on another user's event is audited without changing evento", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    await insertarEvento(client);
    const eventoAntes = await snapshotEvento(client);
    const auditoriaAntes = await cantidadAuditoria(client, "evento_update", fixtures.users.tripulacion);

    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users.tripulacion]);
    const update = await client.query("UPDATE public.evento SET tipo = 'modificado' WHERE id = $1", [eventoId]);
    await client.query("RESET ROLE");

    const eventoDespues = await snapshotEvento(client);
    const auditoriaDespues = await cantidadAuditoria(client, "evento_update", fixtures.users.tripulacion);
    expect(update.rowCount).toBe(0);
    expect(auditoriaDespues).toBe(auditoriaAntes + 1);
    expect(eventoDespues).toEqual(eventoAntes);
  } finally {
    await terminarTransaccion(client);
  }
});

test("the append-only triggers stay enabled for evento", async () => {
  assertSetupReady(setupError);
  const client = await iniciarTransaccion();
  try {
    const triggers = await client.query(
      `SELECT tgname, tgenabled FROM pg_trigger
       WHERE tgrelid = 'public.evento'::regclass
         AND tgname IN (
           'evento_rechazar_update', 'evento_rechazar_delete', 'evento_rechazar_truncate',
           'evento_auditar_update', 'evento_auditar_delete'
         )
       ORDER BY tgname`,
    );

    expect(triggers.rows).toEqual([
      { tgname: "evento_auditar_delete", tgenabled: "O" },
      { tgname: "evento_auditar_update", tgenabled: "O" },
      { tgname: "evento_rechazar_delete", tgenabled: "O" },
      { tgname: "evento_rechazar_truncate", tgenabled: "O" },
      { tgname: "evento_rechazar_update", tgenabled: "O" },
    ]);
  } finally {
    await terminarTransaccion(client);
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
    await terminarTransaccion(client);
  }
});

test("releases the client when BEGIN fails", async () => {
  const error = new Error("BEGIN failed");
  const client = {
    query: vi.fn().mockRejectedValue(error),
    release: vi.fn(),
  } as unknown as import("pg").PoolClient;
  const connectSpy = vi.spyOn(pool, "connect").mockImplementation(async () => client);

  try {
    await expect(iniciarTransaccion()).rejects.toBe(error);
    expect(client.release).toHaveBeenCalledTimes(1);
  } finally {
    connectSpy.mockRestore();
  }
});

test("releases the client when ROLLBACK fails", async () => {
  const error = new Error("ROLLBACK failed");
  const client = {
    query: vi.fn().mockRejectedValue(error),
    release: vi.fn(),
  } as unknown as import("pg").PoolClient;
  const connectSpy = vi.spyOn(pool, "connect").mockImplementation(async () => client);

  try {
    const transactionClient = await pool.connect();
    await expect(terminarTransaccion(transactionClient)).rejects.toBe(error);
    expect(client.release).toHaveBeenCalledTimes(1);
  } finally {
    connectSpy.mockRestore();
  }
});
