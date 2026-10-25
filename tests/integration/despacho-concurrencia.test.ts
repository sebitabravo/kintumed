// KIN-014 (#20) · CP-04: dos sesiones reales despachan el mismo móvil. La prueba confirma datos (COMMIT):
// una transacción sin confirmar no es visible para la otra sesión. Lo que queda en la base es acotado:
// los eventos, que son append-only y quedan atados al actor dedicado de esta prueba, que nunca se borra
// (si se borrara, limpiar() de otros archivos fallaría por la FK evento.actor_id).
import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

type ErrorBd = { code?: string; message?: string };

const ID = {
  base: 30161,
  movilUno: 30151,
  movilDos: 30152,
  solicitudUno: "00000000-0000-4000-8000-0000000006a1",
  solicitudDos: "00000000-0000-4000-8000-0000000006a2",
  solicitudTres: "00000000-0000-4000-8000-0000000006a3",
  solicitudCuatro: "00000000-0000-4000-8000-0000000006a4",
  operadoraConcurrencia: "00000000-0000-4000-8000-0000000006b1",
  tripulanteTango: "00000000-0000-4000-8000-0000000006b2",
  tripulanteCharly: "00000000-0000-4000-8000-0000000006b3",
} as const;
const SOLICITUDES = [ID.solicitudUno, ID.solicitudDos, ID.solicitudTres, ID.solicitudCuatro];
const MOVILES = [ID.movilUno, ID.movilDos];
const TRIPULANTES = [ID.tripulanteTango, ID.tripulanteCharly];
const TRIPULACION = JSON.stringify([
  { usuario_id: ID.tripulanteTango, funcion: "tango" },
  { usuario_id: ID.tripulanteCharly, funcion: "charly" },
]);

// Catálogos que la prueba crea solo si faltan (CI arranca de una base limpia); los que cree se borran al final.
const creados = { tipoMovil: [] as number[], tipoHito: [] as number[] };

let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
    await enTransaccion(async (client) => {
      await limpiarConcurrencia(client);
      await prepararConcurrencia(client);
    });
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    await enTransaccion(limpiarConcurrencia);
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

async function prepararConcurrencia(client: PoolClient): Promise<void> {
  await limpiarConcurrencia(client);
  await asegurarCatalogos(client);

  await client.query(
    `INSERT INTO public.base (id, codigo, nombre, vigente)
     VALUES ($1, 'B014C', 'Base KIN-014 concurrencia', TRUE)`,
    [ID.base],
  );

  const { rows: roles } = await client.query<{ codigo: string; id: number }>(
    "SELECT codigo, id FROM public.rol WHERE codigo IN ('operadora', 'tripulacion')",
  );
  const rolDe = Object.fromEntries(roles.map((rol) => [rol.codigo, rol.id]));
  // El actor de los eventos no se borra: ON CONFLICT lo deja intacto entre corridas.
  await client.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
     VALUES ($1, $2, 'Operadora de concurrencia KIN-014', 'Personal de prueba', NULL, TRUE, now())
     ON CONFLICT (id) DO NOTHING`,
    [ID.operadoraConcurrencia, rolDe.operadora],
  );
  await client.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en) VALUES
       ($1, $3, 'Tripulante de concurrencia KIN-014 A', 'Personal de prueba', NULL, TRUE, now()),
       ($2, $3, 'Tripulante de concurrencia KIN-014 B', 'Personal de prueba', NULL, TRUE, now())`,
    [ID.tripulanteTango, ID.tripulanteCharly, rolDe.tripulacion],
  );

  const ava = await tipoPorCodigo(client, "AVA");
  const ats = await tipoPorCodigo(client, "ATS");
  for (const [id, numero] of [
    [ID.movilUno, "K14C-01"],
    [ID.movilDos, "K14C-02"],
  ] as const) {
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado, vigente)
       VALUES ($1, $2, $3, $4, 'disponible', TRUE)`,
      [id, numero, ava, ID.base],
    );
  }

  for (const id of SOLICITUDES) {
    await client.query(
      `INSERT INTO public.solicitud_traslado
         (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
          destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
       VALUES ($1, now(), 30001, $2, 30001, 30001, $3, 30001, $4, 'programada', now(), now())`,
      [id, ID.operadoraConcurrencia, fixtures.patientIds[0], ats],
    );
  }
}

async function asegurarCatalogos(client: PoolClient): Promise<void> {
  const tipos: [string, number, string, number][] = [
    ["ATS", 30171, "Transporte simple", 1],
    ["BAS", 30172, "Básico", 2],
    ["AVA", 30173, "Avanzado", 3],
  ];
  for (const [codigo, id, nombre, nivel] of tipos) {
    const { rowCount } = await client.query("SELECT 1 FROM public.tipo_movil WHERE codigo = $1", [codigo]);
    if (rowCount === 0) {
      await client.query(
        "INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima, nivel) VALUES ($1, $2, $3, '2', $4)",
        [id, codigo, nombre, nivel],
      );
      creados.tipoMovil.push(id);
    }
  }
  const { rowCount: hitos } = await client.query("SELECT 1 FROM public.tipo_hito WHERE codigo = 'despacho'");
  if (hitos === 0) {
    await client.query("INSERT INTO public.tipo_hito (id, codigo, orden) VALUES (30181, 'despacho', 1)");
    creados.tipoHito.push(30181);
  }
}

async function tipoPorCodigo(client: PoolClient, codigo: string): Promise<number> {
  const { rows } = await client.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = $1", [
    codigo,
  ]);
  return rows[0].id;
}

// Idempotente: borra lo que esta prueba escribe (atenciones, tripulación, hitos, solicitudes, móviles, base,
// tripulantes y catálogos creados). No borra eventos: son append-only y el actor queda fijo.
async function limpiarConcurrencia(client: PoolClient): Promise<void> {
  await client.query(
    `DELETE FROM public.hito_atencion WHERE atencion_id IN
       (SELECT id FROM public.atencion_traslado WHERE solicitud_id = ANY($1::uuid[]))`,
    [SOLICITUDES],
  );
  await client.query(
    `DELETE FROM public.tripulante_atencion WHERE atencion_id IN
       (SELECT id FROM public.atencion_traslado WHERE solicitud_id = ANY($1::uuid[]))`,
    [SOLICITUDES],
  );
  await client.query("DELETE FROM public.atencion_traslado WHERE solicitud_id = ANY($1::uuid[])", [SOLICITUDES]);
  await client.query("DELETE FROM public.solicitud_traslado WHERE id = ANY($1::uuid[])", [SOLICITUDES]);
  await client.query("DELETE FROM public.movil WHERE id = ANY($1::smallint[])", [MOVILES]);
  await client.query("DELETE FROM public.usuario WHERE id = ANY($1::uuid[])", [TRIPULANTES]);
  await client.query("DELETE FROM public.base WHERE id = $1 AND codigo = 'B014C'", [ID.base]);
  if (creados.tipoMovil.length > 0) {
    await client.query("DELETE FROM public.tipo_movil WHERE id = ANY($1::int[])", [creados.tipoMovil]);
    creados.tipoMovil.length = 0;
  }
  if (creados.tipoHito.length > 0) {
    await client.query("DELETE FROM public.tipo_hito WHERE id = ANY($1::int[])", [creados.tipoHito]);
    creados.tipoHito.length = 0;
  }
}

// Sesión autenticada dentro de una transacción ya abierta por el llamador (BEGIN).
async function actuarComoOperadora(client: PoolClient): Promise<void> {
  await client.query("SET LOCAL ROLE authenticated");
  await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [ID.operadoraConcurrencia]);
}

async function despacharEnSesion(solicitud: string, movil: number): Promise<ErrorBd | undefined> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await actuarComoOperadora(client);
    await client.query("SELECT * FROM public.despachar_solicitud($1, $2, $3::jsonb)", [solicitud, movil, TRIPULACION]);
    await client.query("COMMIT");
    return undefined;
  } catch (caught) {
    await client.query("ROLLBACK");
    return caught as ErrorBd;
  } finally {
    client.release();
  }
}

// Espera, con plazo, a que la sesión `pid` quede bloqueada por otra. Es preparación de la prueba: el
// resultado que se afirma sale de la base, no del tiempo transcurrido.
async function esperarBloqueo(pid: number): Promise<void> {
  for (let intento = 0; intento < 200; intento += 1) {
    const { rows } = await pool.query<{ bloqueada: boolean }>(
      "SELECT cardinality(pg_blocking_pids($1)) > 0 AS bloqueada",
      [pid],
    );
    if (rows[0].bloqueada) return;
    await new Promise((resolver) => setTimeout(resolver, 25));
  }
  throw new Error("La segunda sesión no quedó bloqueada esperando el móvil; la prueba CP-04 no es válida.");
}

test("CP-04: con dos sesiones, la segunda espera el móvil y falla sin efectos", async () => {
  assertSetupReady(setupError);
  const primera = await pool.connect();
  const segunda = await pool.connect();
  try {
    await primera.query("BEGIN");
    await actuarComoOperadora(primera);
    await primera.query("SELECT * FROM public.despachar_solicitud($1, $2, $3::jsonb)", [
      ID.solicitudUno,
      ID.movilUno,
      TRIPULACION,
    ]);

    await segunda.query("BEGIN");
    const { rows } = await segunda.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    await actuarComoOperadora(segunda);
    const intento = segunda
      .query("SELECT * FROM public.despachar_solicitud($1, $2, $3::jsonb)", [
        ID.solicitudDos,
        ID.movilUno,
        TRIPULACION,
      ])
      .then(
        () => undefined,
        (error: ErrorBd) => error,
      );

    await esperarBloqueo(rows[0].pid);
    await primera.query("COMMIT");
    const errorSegunda = await intento;
    await segunda.query("ROLLBACK");

    expect(errorSegunda).toMatchObject({ code: "P0001", message: "movil_no_disponible" });
  } finally {
    // Si una aserción falla antes del COMMIT, la transacción abierta retendría el bloqueo del móvil.
    await primera.query("ROLLBACK").catch(() => undefined);
    await segunda.query("ROLLBACK").catch(() => undefined);
    primera.release();
    segunda.release();
  }

  const { rows: estado } = await pool.query<{ estadoSolicitud: string; estadoMovil: string }>(
    `SELECT
       (SELECT estado FROM public.solicitud_traslado WHERE id = $1) AS "estadoSolicitud",
       (SELECT estado FROM public.movil WHERE id = $2) AS "estadoMovil"`,
    [ID.solicitudUno, ID.movilUno],
  );
  expect(estado[0]).toEqual({ estadoSolicitud: "despachada", estadoMovil: "despachado" });

  const { rows: efectos } = await pool.query<{ solicitud: string; atenciones: number; tripulantes: number }>(
    `SELECT s.id::text AS solicitud,
            (SELECT count(*)::int FROM public.atencion_traslado AS a WHERE a.solicitud_id = s.id) AS atenciones,
            (SELECT count(*)::int FROM public.tripulante_atencion AS t
               JOIN public.atencion_traslado AS a ON a.id = t.atencion_id
               WHERE a.solicitud_id = s.id) AS tripulantes
     FROM public.solicitud_traslado AS s
     WHERE s.id = ANY($1::uuid[])
     ORDER BY s.id`,
    [[ID.solicitudUno, ID.solicitudDos]],
  );
  expect(efectos).toEqual([
    { solicitud: ID.solicitudUno, atenciones: 1, tripulantes: 2 },
    { solicitud: ID.solicitudDos, atenciones: 0, tripulantes: 0 },
  ]);
  const { rows: estadoSegunda } = await pool.query<{ estado: string }>(
    "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
    [ID.solicitudDos],
  );
  expect(estadoSegunda).toEqual([{ estado: "programada" }]);
});

test("CP-04: dos despachos simultáneos del mismo móvil dan exactamente un éxito", async () => {
  assertSetupReady(setupError);
  const resultados = await Promise.all([
    despacharEnSesion(ID.solicitudTres, ID.movilDos),
    despacharEnSesion(ID.solicitudCuatro, ID.movilDos),
  ]);

  const exitos = resultados.filter((error) => error === undefined);
  const fallos = resultados.filter((error): error is ErrorBd => error !== undefined);
  expect(exitos).toHaveLength(1);
  expect(fallos).toEqual([expect.objectContaining({ code: "P0001", message: "movil_no_disponible" })]);

  const { rows } = await pool.query<{ atenciones: number }>(
    "SELECT count(*)::int AS atenciones FROM public.atencion_traslado WHERE movil_id = $1",
    [ID.movilDos],
  );
  expect(rows).toEqual([{ atenciones: 1 }]);
});
