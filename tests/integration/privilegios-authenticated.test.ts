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
  // has_table_privilege incluye grants heredados de PUBLIC; information_schema solo muestra grants directos.
  const { rows } = await pool.query<{ rol: string; tabla: string; privilegio: string }>(
    `SELECT r.rol, c.relname AS tabla, p.privilegio
     FROM pg_class AS c
     JOIN pg_namespace AS n ON n.oid = c.relnamespace
     CROSS JOIN unnest($1::text[]) AS r(rol)
     CROSS JOIN unnest($2::text[]) AS p(privilegio)
     WHERE n.nspname = 'public' AND c.relkind = 'r'
       AND has_table_privilege(r.rol, c.oid, p.privilegio)`,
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
    const { rows } = await client.query<{ rol: string; privilegio: string }>(
      `SELECT r.rol, p.privilegio
       FROM pg_class AS c
       CROSS JOIN unnest($1::text[]) AS r(rol)
       CROSS JOIN unnest($2::text[]) AS p(privilegio)
       WHERE c.oid = 'public.kin005_privilegios_probe'::regclass
         AND has_table_privilege(r.rol, c.oid, p.privilegio)`,
      [ROLES_EXPUESTOS, PRIVILEGIOS_SIN_BARRERA],
    );
    expect(rows).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
