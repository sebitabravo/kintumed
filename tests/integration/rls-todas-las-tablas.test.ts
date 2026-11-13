import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

// Auditoría de deuda (KIN-004): `anon` y `authenticated` reciben privilegios por defecto sobre `public`. Sin RLS, una
// tabla nueva quedaría abierta; esta prueba falla si alguna tabla de `public` no tiene RLS habilitado y forzado.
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

test("toda tabla de public tiene RLS habilitado y forzado", async () => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<{ tabla: string; habilitado: boolean; forzado: boolean }>(
    `SELECT c.relname AS tabla, c.relrowsecurity AS habilitado, c.relforcerowsecurity AS forzado
     FROM pg_class AS c
     JOIN pg_namespace AS n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
     ORDER BY c.relname`,
  );
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.filter(({ habilitado }) => !habilitado).map(({ tabla }) => tabla)).toEqual([]);
  expect(rows.filter(({ forzado }) => !forzado).map(({ tabla }) => tabla)).toEqual([]);
});
