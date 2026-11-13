import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

// Informe 2, §3.4 «Integridad en la base»: claves foráneas con ON DELETE RESTRICT, para que ningún registro con
// historial pueda borrarse. `NO ACTION` también bloquea, pero el Informe nombra RESTRICT y así queda explícito.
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

test("toda clave foránea de public usa ON DELETE RESTRICT", async () => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<{ restriccion: string; accion: string }>(
    `SELECT c.conname AS restriccion, c.confdeltype AS accion
     FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
     WHERE n.nspname = 'public' AND c.contype = 'f' ORDER BY c.conname`,
  );
  expect(rows.length).toBeGreaterThan(40);
  expect(rows.filter(({ accion }) => accion !== "r").map(({ restriccion }) => restriccion)).toEqual([]);
});
