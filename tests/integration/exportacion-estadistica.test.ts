import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

type DbError = { code?: string; message?: string };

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

async function comoRol(
  client: PoolClient,
  usuarioId: string,
  sql: string,
  values: unknown[] = [],
): Promise<{ rows: Record<string, unknown>[]; error?: DbError }> {
  await client.query("SAVEPOINT exportacion");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuarioId]);
    const resultado = await client.query(sql, values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT exportacion");
    return { rows: resultado.rows };
  } catch (caught) {
    await client.query("ROLLBACK TO SAVEPOINT exportacion");
    await client.query("RELEASE SAVEPOINT exportacion");
    return { rows: [], error: caught as DbError };
  }
}

describe("exportacion_estadistica (KIN-027)", () => {
  it("solo jefatura registra vía RPC y bloquea mutaciones", async () => {
    assertSetupReady(setupError);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const operadora = await comoRol(client, fixtures.users.operadora, `
        SELECT public.registrar_exportacion_estadistica(
          '2026-11-01'::date, '2026-11-30'::date, 'csv', 1, 'abc123'
        ) AS id
      `);
      expect(operadora.error?.message).toContain("rol_no_autorizado");

      const jefatura = await comoRol(client, fixtures.users.jefatura, `
        SELECT public.registrar_exportacion_estadistica(
          '2026-11-01'::date, '2026-11-30'::date, 'csv', 2, 'def4567890abcdef'
        ) AS id
      `);
      expect(jefatura.error).toBeUndefined();
      const id = jefatura.rows[0]?.id;
      expect(id).toBeTruthy();

      const update = await comoRol(
        client,
        fixtures.users.jefatura,
        "UPDATE public.exportacion_estadistica SET filas = 99 WHERE id = $1",
        [id],
      );
      expect(update.rows).toHaveLength(0);

      const lectura = await comoRol(
        client,
        fixtures.users.auditor,
        "SELECT filas FROM public.exportacion_estadistica WHERE id = $1",
        [id],
      );
      expect(lectura.rows[0]?.filas).toBe(2);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});