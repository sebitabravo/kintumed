// KIN-014 (#20) · criterio 6: una solicitud programada aparece en la cola de despacho con su próxima acción y
// sale de la cola al despacharse. Usa la consulta real de la bandeja (cargarBandeja) con un JWT de operadora,
// sobre una solicitud programada por evaluar_solicitud (KIN-010). Los datos se confirman (la bandeja lee por
// HTTP y no ve transacciones abiertas); por eso la prueba limpia lo que escribe y deja solo eventos del actor
// dedicado, que es append-only.
import { createClient } from "@supabase/supabase-js";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { proximaAccionBandeja } from "../../src/lib/solicitud/bandeja";
import { cargarBandeja } from "../../src/lib/supabase/bandeja";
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

const ID = {
  clave: 30293,
  base: 30291,
  movil: 30292,
  solicitud: "00000000-0000-4000-8000-0000000008a1",
  operadoraCola: "00000000-0000-4000-8000-0000000008b1",
  tripulanteTango: "00000000-0000-4000-8000-0000000008b2",
  tripulanteCharly: "00000000-0000-4000-8000-0000000008b3",
} as const;
const TRIPULACION = JSON.stringify([
  { usuario_id: ID.tripulanteTango, funcion: "tango" },
  { usuario_id: ID.tripulanteCharly, funcion: "charly" },
]);
const FECHA_PROGRAMADA = "2026-10-30T15:00:00Z";

// Catálogos que la prueba crea solo si faltan (CI arranca de una base limpia); los que cree se borran al final.
const creados = { tipoMovil: [] as number[], tipoHito: [] as number[] };
let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
    await enTransaccion(async (client) => {
      await limpiarCola(client);
      await prepararCola(client);
    });
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    await enTransaccion(limpiarCola);
  } finally {
    await limpiar();
    await pool.end();
  }
});

async function enTransaccion(trabajo: (client: PoolClient) => Promise<void>): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await trabajo(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function prepararCola(client: PoolClient): Promise<void> {
  const { rows: roles } = await client.query<{ codigo: string; id: number }>(
    "SELECT codigo, id FROM public.rol WHERE codigo IN ('operadora', 'tripulacion')",
  );
  const rolDe = Object.fromEntries(roles.map((rol) => [rol.codigo, rol.id]));

  await client.query(
    `INSERT INTO public.clave_traslado (id, descripcion, tipo, requiere_cama, vigente)
     VALUES ($1, 'Clave sintética KIN-014 cola', 'destino', FALSE, TRUE)`,
    [ID.clave],
  );
  await client.query(
    `INSERT INTO public.base (id, codigo, nombre, vigente)
     VALUES ($1, 'B014Q', 'Base KIN-014 cola', TRUE)`,
    [ID.base],
  );
  await asegurarTipoMovil(client, "ATS", 30294, "Transporte simple", 1);
  await asegurarTipoMovil(client, "AVA", 30295, "Avanzado", 3);
  await asegurarTipoHito(client);
  const ava = await tipoPorCodigo(client, "AVA");
  const ats = await tipoPorCodigo(client, "ATS");

  // El actor de los eventos no se borra (FK evento.actor_id): ON CONFLICT lo deja intacto entre corridas.
  await client.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
     VALUES ($1, $2, 'Operadora de cola KIN-014', 'Personal de prueba', NULL, TRUE, now())
     ON CONFLICT (id) DO NOTHING`,
    [ID.operadoraCola, rolDe.operadora],
  );
  await client.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en) VALUES
       ($1, $3, 'Tripulante de cola KIN-014 A', 'Personal de prueba', NULL, TRUE, now()),
       ($2, $3, 'Tripulante de cola KIN-014 B', 'Personal de prueba', NULL, TRUE, now())`,
    [ID.tripulanteTango, ID.tripulanteCharly, rolDe.tripulacion],
  );

  await client.query(
    `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado, vigente)
     VALUES ($1, 'K14Q-01', $2, $3, 'disponible', TRUE)`,
    [ID.movil, ava, ID.base],
  );

  await client.query(
    `INSERT INTO public.solicitud_traslado
       (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
        destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
     VALUES ($1, now(), 30001, $2, $3, 30001, $4, 30001, $5, 'registrada', now())`,
    [ID.solicitud, ID.operadoraCola, ID.clave, fixtures.patientIds[0], ats],
  );
}

async function asegurarTipoMovil(
  client: PoolClient,
  codigo: string,
  id: number,
  nombre: string,
  nivel: number,
): Promise<void> {
  const { rowCount } = await client.query("SELECT 1 FROM public.tipo_movil WHERE codigo = $1", [codigo]);
  if (rowCount === 0) {
    await client.query(
      "INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima, nivel) VALUES ($1, $2, $3, '2', $4)",
      [id, codigo, nombre, nivel],
    );
    creados.tipoMovil.push(id);
  }
}

// La RPC de despacho exige el hito 'despacho': en una base limpia (CI) no existe hasta que se crea aquí.
async function asegurarTipoHito(client: PoolClient): Promise<void> {
  const { rowCount } = await client.query("SELECT 1 FROM public.tipo_hito WHERE codigo = 'despacho'");
  if (rowCount === 0) {
    await client.query("INSERT INTO public.tipo_hito (id, codigo, orden) VALUES (30296, 'despacho', 1)");
    creados.tipoHito.push(30296);
  }
}

async function tipoPorCodigo(client: PoolClient, codigo: string): Promise<number> {
  const { rows } = await client.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = $1", [
    codigo,
  ]);
  return rows[0].id;
}

// Idempotente. No borra eventos (append-only): quedan atados al actor dedicado, que no se borra.
async function limpiarCola(client: PoolClient): Promise<void> {
  await client.query(
    `DELETE FROM public.hito_atencion WHERE atencion_id IN
       (SELECT id FROM public.atencion_traslado WHERE solicitud_id = $1)`,
    [ID.solicitud],
  );
  await client.query(
    `DELETE FROM public.tripulante_atencion WHERE atencion_id IN
       (SELECT id FROM public.atencion_traslado WHERE solicitud_id = $1)`,
    [ID.solicitud],
  );
  await client.query("DELETE FROM public.atencion_traslado WHERE solicitud_id = $1", [ID.solicitud]);
  await client.query("DELETE FROM public.solicitud_traslado WHERE id = $1", [ID.solicitud]);
  await client.query("DELETE FROM public.movil WHERE id = $1", [ID.movil]);
  await client.query("DELETE FROM public.usuario WHERE id = ANY($1::uuid[])", [
    [ID.tripulanteTango, ID.tripulanteCharly],
  ]);
  await client.query("DELETE FROM public.base WHERE id = $1 AND codigo = 'B014Q'", [ID.base]);
  await client.query("DELETE FROM public.clave_traslado WHERE id = $1", [ID.clave]);
  if (creados.tipoMovil.length > 0) {
    await client.query("DELETE FROM public.tipo_movil WHERE id = ANY($1::int[])", [creados.tipoMovil]);
    creados.tipoMovil.length = 0;
  }
  if (creados.tipoHito.length > 0) {
    await client.query("DELETE FROM public.tipo_hito WHERE id = ANY($1::int[])", [creados.tipoHito]);
    creados.tipoHito.length = 0;
  }
}

// Ejecuta como el actor dedicado dentro de una transacción confirmada: los eventos quedan con ese actor.
async function comoActor<T extends Record<string, unknown>>(sql: string, params: unknown[]): Promise<T[]> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [ID.operadoraCola]);
    const { rows } = await client.query<T>(sql, params);
    await client.query("COMMIT");
    return rows;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

test("una solicitud programada aparece en la cola de despacho y sale al despacharse", async () => {
  assertSetupReady(setupError);

  // KIN-010: la programación pasa por evaluar_solicitud, la misma ruta que usa la operadora.
  const [programada] = await comoActor<{ estado: string }>(
    "SELECT estado FROM public.evaluar_solicitud($1, 'programar', $2, NULL, NULL, NULL)",
    [ID.solicitud, FECHA_PROGRAMADA],
  );
  expect(programada).toEqual({ estado: "programada" });

  const token = await crearSesionSintetica("operadora");
  const supabase = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // La semilla local deja decenas de programadas y la página 1 trae las más antiguas: se busca por folio,
  // que es el filtro exacto de la bandeja (interpretarBusqueda), para que la solicitud de la prueba esté presente.
  const [{ folio }] = (
    await pool.query<{ folio: number }>("SELECT folio FROM public.solicitud_traslado WHERE id = $1", [ID.solicitud])
  ).rows;
  const colaDeDespacho = { q: String(folio), estado: "programada" as const, propietario: "todas" as const, pagina: 1 };

  const antes = await cargarBandeja(supabase, colaDeDespacho, []);
  expect(antes.ok).toBe(true);
  if (!antes.ok) return;
  const filaEnCola = antes.filas.find((fila) => fila.id === ID.solicitud);
  expect(filaEnCola).toMatchObject({ estado: "programada", claveRequiereCama: false });
  // La próxima acción sale de la fila que devolvió la bandeja, no de un valor fijo de la prueba.
  expect(filaEnCola && proximaAccionBandeja(filaEnCola.estado, filaEnCola.claveRequiereCama)).toEqual({
    accion: "asignar_movil",
    etiqueta: "Asignar móvil",
  });

  // CU-07: el despacho pasa por la RPC, la misma vía que la pantalla de despacho. Si falla, comoActor lanza.
  const [atencion] = await comoActor<{ estado: string }>(
    "SELECT estado FROM public.despachar_solicitud($1, $2, $3::jsonb)",
    [ID.solicitud, ID.movil, TRIPULACION],
  );
  expect(atencion).toEqual({ estado: "despachada" });

  const despues = await cargarBandeja(supabase, colaDeDespacho, []);
  expect(despues.ok).toBe(true);
  if (!despues.ok) return;
  expect(despues.filas.some((fila) => fila.id === ID.solicitud)).toBe(false);

  // Sale de la cola, pero sigue en la bandeja: la consulta sin filtro de estado la muestra como despachada.
  const sinFiltroDeEstado = await cargarBandeja(supabase, { q: String(folio), propietario: "todas", pagina: 1 }, []);
  expect(sinFiltroDeEstado.ok).toBe(true);
  if (!sinFiltroDeEstado.ok) return;
  expect(sinFiltroDeEstado.filas.find((fila) => fila.id === ID.solicitud)).toMatchObject({ estado: "despachada" });
});
