import type { PoolClient } from "pg";
import { assertSetupReady, pool } from "./_bootstrap";

// Utilidades de las pruebas adversariales (tests/integration/ataques-*.test.ts): todo corre en una transacción
// revertida y el ataque se ejecuta como cliente de PostgREST (rol authenticated con el sub del JWT).
export type DbError = { code?: string; message?: string };
export type ResultadoComo = { rowCount: number; rows: Record<string, unknown>[]; error?: DbError };

export async function enTransaccion(
  setupError: unknown,
  accion: (client: PoolClient) => Promise<void>,
): Promise<void> {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await accion(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

export async function comoUsuario(
  client: PoolClient,
  usuarioId: string,
  sql: string,
  values: unknown[] = [],
  aal?: "aal1" | "aal2",
): Promise<ResultadoComo> {
  await client.query("SAVEPOINT ataque");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuarioId]);
    if (aal) {
      await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: usuarioId, aal }),
      ]);
    }
    const resultado = await client.query(sql, values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT ataque");
    return { rowCount: resultado.rowCount ?? 0, rows: resultado.rows };
  } catch (caught) {
    await client.query("ROLLBACK TO SAVEPOINT ataque");
    await client.query("RELEASE SAVEPOINT ataque");
    return { rowCount: 0, rows: [], error: caught as DbError };
  }
}
