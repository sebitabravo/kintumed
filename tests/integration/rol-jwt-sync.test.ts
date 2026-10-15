import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import type { PoolClient } from "pg";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

let setupError: unknown;
let client: PoolClient | undefined;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
  } catch (error) {
    setupError = error;
  }
});

beforeEach(async () => {
  assertSetupReady(setupError);
  client = await pool.connect();
  await client.query("BEGIN");
});

afterEach(async () => {
  if (!client) return;
  try {
    await client.query("ROLLBACK");
  } finally {
    client.release();
    client = undefined;
  }
});

afterAll(async () => {
  try {
    await limpiar();
  } finally {
    await pool.end();
  }
});

function activeClient(): PoolClient {
  if (!client) throw new Error("No hay transacción de prueba activa.");
  return client;
}

async function appMetadata(userId: string): Promise<Record<string, unknown>> {
  const result = await activeClient().query<{ meta: Record<string, unknown> }>(
    "SELECT raw_app_meta_data AS meta FROM auth.users WHERE id = $1",
    [userId],
  );
  return result.rows[0]?.meta ?? {};
}

test("inserting an active usuario publishes its rol code in app_metadata.role", async () => {
  expect((await appMetadata(fixtures.users.tripulacion)).role).toBe("tripulacion");
  expect((await appMetadata(fixtures.users.jefatura)).role).toBe("jefatura");
});

test("deactivating a usuario removes the role claim so the session loses access", async () => {
  const userId = fixtures.users.operadora;
  await activeClient().query("UPDATE public.usuario SET activo = FALSE WHERE id = $1", [userId]);

  const meta = await appMetadata(userId);
  expect(meta).not.toHaveProperty("role");
  expect(meta).not.toHaveProperty("user_role");
});

test("changing rol_id or reactivating republishes the current rol code", async () => {
  const userId = fixtures.users.operadora;
  await activeClient().query("UPDATE public.usuario SET activo = FALSE WHERE id = $1", [userId]);
  await activeClient().query("UPDATE public.usuario SET activo = TRUE, rol_id = 4 WHERE id = $1", [userId]);

  expect((await appMetadata(userId)).role).toBe("jefatura");
});

test("the sync keeps unrelated app_metadata keys and drops a stale user_role key", async () => {
  const userId = fixtures.users.gestor_cama;
  await activeClient().query(
    `UPDATE auth.users
     SET raw_app_meta_data = raw_app_meta_data || '{"user_role": "admin", "provider": "email"}'::jsonb
     WHERE id = $1`,
    [userId],
  );
  await activeClient().query("UPDATE public.usuario SET rol_id = 2 WHERE id = $1", [userId]);

  const meta = await appMetadata(userId);
  expect(meta.role).toBe("gestor_cama");
  expect(meta.provider).toBe("email");
  expect(meta).not.toHaveProperty("user_role");
});
