import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

// TRUNCATE no pasa por RLS ni dispara políticas: un privilegio aquí evita cualquier barrera de fila.
const PRIVILEGIOS_SIN_BARRERA = ["TRUNCATE", "REFERENCES", "TRIGGER"];
const ROLES_EXPUESTOS = ["anon", "authenticated"];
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

test("anon and authenticated have no TRUNCATE, REFERENCES or TRIGGER on public tables", async () => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<{ grantee: string; table_name: string; privilege_type: string }>(
    `SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants
     WHERE table_schema = 'public' AND grantee = ANY($1::text[]) AND privilege_type = ANY($2::text[])`,
    [ROLES_EXPUESTOS, PRIVILEGIOS_SIN_BARRERA],
  );
  expect(rows).toEqual([]);
});

test("authenticated cannot TRUNCATE auditoria_acceso", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let code: string | undefined;
    try {
      await client.query("SET LOCAL ROLE authenticated");
      await client.query("TRUNCATE public.auditoria_acceso");
    } catch (error) {
      code = (error as { code?: string }).code;
    }
    expect(code).toBe("42501");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("tables created later do not grant TRUNCATE, REFERENCES or TRIGGER to anon or authenticated", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("CREATE TABLE public.kin005_privilegios_probe (id integer)");
    const { rows } = await client.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.role_table_grants
       WHERE table_schema = 'public' AND table_name = 'kin005_privilegios_probe'
         AND grantee = ANY($1::text[]) AND privilege_type = ANY($2::text[])`,
      [ROLES_EXPUESTOS, PRIVILEGIOS_SIN_BARRERA],
    );
    expect(rows).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
