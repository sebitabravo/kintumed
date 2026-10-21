import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  await pool.end();
});

// La bandeja recibe cambios por Realtime solo si ambas tablas están en la publicación. La migración se
// aplica dos veces para comprobar que es idempotente (Supabase puede reaplicarla).
test("publica solicitud_traslado y evento de forma idempotente", async () => {
  assertSetupReady(setupError);
  const sql = readFileSync(
    new URL("../../supabase/migrations/00034_bandeja_realtime.sql", import.meta.url),
    "utf8",
  );
  await pool.query(sql);
  await pool.query(sql);

  const { rows } = await pool.query<{ tablename: string }>(
    `SELECT tablename
     FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
     ORDER BY tablename`,
  );
  expect(rows.map((fila) => fila.tablename)).toEqual(
    expect.arrayContaining(["evento", "solicitud_traslado"]),
  );
});
