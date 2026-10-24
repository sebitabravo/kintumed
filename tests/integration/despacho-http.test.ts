// KIN-014 (#20) · ruta HTTP de las RPC de despacho: PostgREST pasa el jsonb, devuelve el error de la función y
// aplica el rol. Solo caminos de rechazo: no escriben filas ni eventos, así que no dejan residuo.
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearSesionSintetica,
  crearUsuariosSinteticos,
  fixtures,
  LOCAL_ANON_KEY,
  LOCAL_API_URL,
  limpiar,
  pool,
} from "./_bootstrap";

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
  await limpiar();
  await pool.end();
});

async function clienteComo(rol: "operadora" | "tripulacion") {
  const token = await crearSesionSintetica(rol);
  return createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// La solicitud fixture está en `registrada`: el rechazo ocurre antes de tocar cualquier fila.
const SOLICITUD_NO_PROGRAMADA = fixtures.requestIds[0];

test("listar_moviles_compatibles responde por HTTP con estado_invalido fuera de programada", async () => {
  assertSetupReady(setupError);
  const cliente = await clienteComo("operadora");
  const { data, error } = await cliente.rpc("listar_moviles_compatibles", {
    p_solicitud_id: SOLICITUD_NO_PROGRAMADA,
  });
  expect(data).toBeNull();
  expect(error).toMatchObject({ code: "P0001", message: "estado_invalido" });
});

test("despachar_solicitud responde por HTTP con estado_invalido y no cambia la solicitud", async () => {
  assertSetupReady(setupError);
  const cliente = await clienteComo("operadora");
  const { error } = await cliente.rpc("despachar_solicitud", {
    p_solicitud_id: SOLICITUD_NO_PROGRAMADA,
    p_movil_id: 30001,
    p_tripulacion: [{ usuario_id: fixtures.users.tripulacion, funcion: "tango" }],
  });
  expect(error).toMatchObject({ code: "P0001", message: "estado_invalido" });

  const { rows } = await pool.query<{ estado: string }>("SELECT estado FROM public.solicitud_traslado WHERE id = $1", [
    SOLICITUD_NO_PROGRAMADA,
  ]);
  expect(rows).toEqual([{ estado: "registrada" }]);
});

test("una tripulación recibe rol_no_autorizado por HTTP al llamar la RPC de despacho", async () => {
  assertSetupReady(setupError);
  const cliente = await clienteComo("tripulacion");
  const { error } = await cliente.rpc("despachar_solicitud", {
    p_solicitud_id: SOLICITUD_NO_PROGRAMADA,
    p_movil_id: 30001,
    p_tripulacion: [{ usuario_id: fixtures.users.tripulacion, funcion: "tango" }],
  });
  expect(error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
});
