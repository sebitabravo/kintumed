import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

// CU-02 paso 3 y SP 1.1 (Informe 2): el alta registra requerimientos y condiciones del paciente.
type ErrorBd = { code?: string; message?: string };
let secuenciaOperacion = 0;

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

async function transaccion(prueba: (client: PoolClient, requerimientos: number[]) => Promise<void>): Promise<void> {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: number }>(
      "SELECT id FROM public.requerimiento WHERE vigente ORDER BY id LIMIT 3",
    );
    await prueba(client, rows.map(({ id }) => id));
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function registrar(client: PoolClient, usuario: string, codigo: string, requerimientos: number[] | null) {
  await client.query("SAVEPOINT alta");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuario]);
    const resultado = await client.query(
      `SELECT id FROM public.registrar_solicitud(30001::smallint, 30001::smallint, 30001::smallint, 30001::smallint,
         30001::smallint, $1, NULL, NULL, $2::smallint[], $3::uuid)`,
      [codigo, requerimientos, `550e8400-e29b-41d4-a717-${String(++secuenciaOperacion).padStart(12, "0")}`],
    );
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT alta");
    return { id: resultado.rows[0]?.id as string, error: undefined as ErrorBd | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT alta");
    await client.query("RELEASE SAVEPOINT alta");
    return { id: "", error: error as ErrorBd };
  }
}

const guardados = async (client: PoolClient, solicitud: string): Promise<number[]> =>
  (
    await client.query<{ requerimiento_id: number }>(
      "SELECT requerimiento_id FROM public.solicitud_requerimiento WHERE solicitud_id = $1 ORDER BY requerimiento_id",
      [solicitud],
    )
  ).rows.map(({ requerimiento_id }) => requerimiento_id);

test("guarda los requerimientos elegidos en la misma transacción del alta", () =>
  transaccion(async (client, requerimientos) => {
    const { id, error } = await registrar(client, fixtures.users.operadora, "PAC-7001", requerimientos);
    expect(error).toBeUndefined();
    expect(await guardados(client, id)).toEqual(requerimientos);
  }));

test("sin requerimientos el alta funciona igual (parámetro opcional)", () =>
  transaccion(async (client) => {
    for (const valor of [[], null]) {
      const { id, error } = await registrar(client, fixtures.users.operadora, `PAC-70${valor ? "02" : "03"}`, valor);
      expect(error).toBeUndefined();
      expect(await guardados(client, id)).toEqual([]);
    }
  }));

test("rechaza un requerimiento repetido, inexistente o no vigente sin dejar la solicitud", () =>
  transaccion(async (client, requerimientos) => {
    await client.query("UPDATE public.requerimiento SET vigente = false WHERE id = $1", [requerimientos[2]]);
    const antes = (await client.query("SELECT count(*)::int AS total FROM public.solicitud_traslado")).rows[0].total;
    for (const lista of [[requerimientos[0], requerimientos[0]], [32000], [requerimientos[2]]]) {
      const { error } = await registrar(client, fixtures.users.operadora, "PAC-7004", lista);
      expect(error, JSON.stringify(lista)).toMatchObject({ code: "P0001", message: "requerimiento_invalido" });
    }
    const despues = (await client.query("SELECT count(*)::int AS total FROM public.solicitud_traslado")).rows[0].total;
    expect(despues).toBe(antes);
  }));

test("sigue exigiendo el rol operadora", () =>
  transaccion(async (client, requerimientos) => {
    const { error } = await registrar(client, fixtures.users.tripulacion, "PAC-7005", requerimientos);
    expect(error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
  }));
