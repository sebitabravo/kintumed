import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { USER_ROLES, type UserRole } from "../../src/db/enums";
import { aplicarMigraciones, assertSetupReady, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

// Auditoría de deuda (KIN-004): `anon` y `authenticated` reciben privilegios por defecto sobre `public`. Sin RLS, una
// tabla nueva quedaría abierta; esta prueba falla si alguna tabla de `public` no tiene RLS habilitado y forzado.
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

const period = "2999-01-01";
const savedCut = { periodo: period, resumen: { kpis: [] } };
const saveCut = `INSERT INTO public.cierre_periodo (periodo, resumen, generado_en)
  VALUES ($1, $2, '2999-02-01T00:00:00Z') ON CONFLICT (periodo) DO NOTHING RETURNING periodo::text`;
const readCut = "SELECT periodo::text, resumen FROM public.cierre_periodo WHERE periodo = $1";

async function inTransaction(run: (client: PoolClient) => Promise<void>): Promise<void> {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await run(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function setClientRole(client: PoolClient, role: UserRole | "anon"): Promise<void> {
  if (role === "anon") {
    await client.query("SET LOCAL ROLE anon");
  } else {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users[role]]);
  }
}

test("cierre_periodo: el rol de servicio guarda y relee el corte sin sobrescribirlo al reintentar", () =>
  inTransaction(async (client) => {
    await client.query("SET LOCAL ROLE service_role");
    expect((await client.query(saveCut, [period, savedCut.resumen])).rows).toEqual([{ periodo: period }]);
    expect((await client.query(saveCut, [period, { kpis: ["reintento"] }])).rows).toEqual([]);
    expect((await client.query(readCut, [period])).rows).toEqual([savedCut]);
  }));

describe.each([...USER_ROLES, "anon"] as const)("cierre_periodo: %s", (role) => {
  test("lee solo si es jefatura o administrador", () => inTransaction(async (client) => {
    await client.query(saveCut, [period, savedCut.resumen]);
    await setClientRole(client, role);
    const result = client.query(readCut, [period]);
    if (role === "anon") {
      await expect(result).rejects.toMatchObject({ code: "42501" });
    } else {
      const canRead = role === "jefatura" || role === "admin";
      expect((await result).rows).toEqual(canRead ? [savedCut] : []);
    }
  }));

  test.each([
    ["INSERT", saveCut, ["2999-02-01", savedCut.resumen]],
    ["UPDATE", "UPDATE public.cierre_periodo SET resumen = '{}' WHERE periodo = $1", [period]],
    ["DELETE", "DELETE FROM public.cierre_periodo WHERE periodo = $1", [period]],
  ])("rechaza %s directo", (_operation, sql, params) => inTransaction(async (client) => {
    await client.query(saveCut, [period, savedCut.resumen]);
    await client.query("SAVEPOINT before_client_write");
    await setClientRole(client, role);
    await expect(client.query(sql, params)).rejects.toMatchObject({ code: "42501" });
    await client.query("ROLLBACK TO SAVEPOINT before_client_write");
    expect((await client.query(readCut, [period])).rows).toEqual([savedCut]);
    expect((await client.query(readCut, ["2999-02-01"])).rows).toEqual([]);
  }));

  test("no puede truncar la tabla (TRUNCATE no pasa por RLS)", () => inTransaction(async (client) => {
    await setClientRole(client, role);
    const { rows } = await client.query("SELECT has_table_privilege('public.cierre_periodo', 'TRUNCATE') AS allowed");
    expect(rows).toEqual([{ allowed: false }]);
  }));
});
