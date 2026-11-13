import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

// CU-07 paso 3: la operadora elige tripulantes. `usuario` solo se ve a sí misma por RLS; la lista sale de una RPC.
type ErrorBd = { code?: string; message?: string };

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

async function como(client: PoolClient, usuario: string, sql: string) {
  await client.query("SAVEPOINT tripulantes");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuario]);
    const resultado = await client.query(sql);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT tripulantes");
    return { rows: resultado.rows as Record<string, unknown>[], error: undefined as ErrorBd | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT tripulantes");
    await client.query("RELEASE SAVEPOINT tripulantes");
    return { rows: [], error: error as ErrorBd };
  }
}

async function transaccion(prueba: (client: PoolClient) => Promise<void>): Promise<void> {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await prueba(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

test("la operadora lista solo cuentas activas de tripulación, sin correo", () =>
  transaccion(async (client) => {
    const { rows, error } = await como(
      client,
      fixtures.users.operadora,
      "SELECT usuario_id, nombre, cargo FROM public.listar_tripulantes_despacho()",
    );
    expect(error).toBeUndefined();
    expect(rows.map(({ usuario_id }) => usuario_id)).toContain(fixtures.users.tripulacion);
    expect(rows.map(({ usuario_id }) => usuario_id)).not.toContain(fixtures.users.operadora);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(["cargo", "nombre", "usuario_id"]);
  }));

test("no lista a una tripulante desactivada", () =>
  transaccion(async (client) => {
    await client.query("UPDATE public.usuario SET activo = false WHERE id = $1", [fixtures.users.tripulacion]);
    const { rows } = await como(
      client,
      fixtures.users.operadora,
      "SELECT usuario_id FROM public.listar_tripulantes_despacho()",
    );
    expect(rows.map(({ usuario_id }) => usuario_id)).not.toContain(fixtures.users.tripulacion);
  }));

test.each(["tripulacion", "gestor_cama", "jefatura"] as const)("rechaza a %s", (rol) =>
  transaccion(async (client) => {
    const { error } = await como(client, fixtures.users[rol], "SELECT * FROM public.listar_tripulantes_despacho()");
    expect(error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
  }));
