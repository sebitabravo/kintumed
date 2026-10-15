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

test("every foreign key column is covered by an index", async () => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<{ table_name: string; fk_column: string }>(
    `SELECT c.conrelid::regclass::text AS table_name, a.attname AS fk_column
     FROM pg_constraint c
     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
     WHERE c.contype = 'f'
       AND c.connamespace = 'public'::regnamespace
       AND NOT EXISTS (
         SELECT 1
         FROM pg_index i
         WHERE i.indrelid = c.conrelid AND i.indkey[0] = a.attnum
       )`,
  );

  expect(rows.map(({ table_name, fk_column }) => `${table_name}.${fk_column}`)).toEqual([]);
});

test("RLS policies evaluate auth.uid() and rol_actual() once per statement", async () => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<{
    tablename: string;
    policyname: string;
    qual: string | null;
    with_check: string | null;
  }>(
    `SELECT tablename, policyname, qual, with_check
     FROM pg_policies
     WHERE schemaname = 'public'`,
  );
  const offenders: string[] = [];
  const unwrappedAuthUid = /(?<!SELECT )auth\.uid\(\)/g;
  const unwrappedRolActual = /(?<!SELECT )(?:public\.)?rol_actual\(\)/g;

  for (const row of rows) {
    for (const expression of [row.qual, row.with_check]) {
      if (!expression) continue;
      if (unwrappedAuthUid.test(expression) || unwrappedRolActual.test(expression)) {
        offenders.push(`${row.policyname}: ${expression}`);
      }
      unwrappedAuthUid.lastIndex = 0;
      unwrappedRolActual.lastIndex = 0;
    }
  }

  expect(offenders).toEqual([]);
});

test("no policy on evento is unconditionally true", async () => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<{ policyname: string; qual: string | null; with_check: string | null }>(
    `SELECT policyname, qual, with_check
     FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'evento'
       AND (qual = 'true' OR with_check = 'true')`,
  );

  expect(rows.map(({ policyname, qual, with_check }) => `${policyname}: ${qual} / ${with_check}`)).toEqual([]);
});

test("every function in public pins search_path", async () => {
  assertSetupReady(setupError);
  const { rows } = await pool.query<{ function_name: string; proconfig: string[] | null }>(
    `SELECT p.oid::regprocedure::text AS function_name, p.proconfig
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
     LEFT JOIN pg_depend d
       ON d.classid = 'pg_proc'::regclass
       AND d.objid = p.oid
       AND d.refclassid = 'pg_extension'::regclass
       AND d.deptype = 'e'
     WHERE n.nspname = 'public' AND d.objid IS NULL`,
  );
  const offenders = rows
    .filter(({ proconfig }) => !proconfig?.some((setting) => setting.startsWith("search_path=")))
    .map(({ function_name }) => function_name);

  expect(offenders).toEqual([]);
});
