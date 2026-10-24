// KIN-014 (#20) · CU-07 paso 2: listado de móviles compatibles. Cada prueba corre en una transacción que
// termina en ROLLBACK: crea sus catálogos y fixtures dentro de ella y no deja filas.
import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

type ErrorBd = { code?: string; message?: string };
type FilaListado = { movil_id: number; numero: string; tipo_codigo: string; base_codigo: string };

const ID = {
  baseVigente: 30231,
  baseNoVigente: 30232,
  solicitudAts: "00000000-0000-4000-8000-0000000007a1",
  solicitudAva: "00000000-0000-4000-8000-0000000007a2",
  solicitudRegistrada: "00000000-0000-4000-8000-0000000007a3",
  solicitudOcupada: "00000000-0000-4000-8000-0000000007a4",
  solicitudInexistente: "00000000-0000-4000-8000-0000000007ff",
  movilDisponibleAva: 30241,
  movilDisponibleBas: 30242,
  movilDisponibleAts: 30243,
  movilDespachado: 30244,
  movilNoVigente: 30245,
  movilBaseNoVigente: 30246,
  movilOcupado: 30247,
  movilSinNivel: 30248,
} as const;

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

async function transaccion(prueba: (client: PoolClient) => Promise<void>): Promise<void> {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await prepararFixtures(client);
    await prueba(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function idTipoMovil(client: PoolClient, codigo: string): Promise<number> {
  const { rows } = await client.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = $1", [
    codigo,
  ]);
  return rows[0].id;
}

async function prepararFixtures(client: PoolClient): Promise<void> {
  await client.query(
    `INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima, nivel) VALUES
       (30251, 'ATS', 'Transporte simple', '2', 1),
       (30252, 'BAS', 'Básico', '2', 2),
       (30253, 'AVA', 'Avanzado', '2', 3),
       (30254, 'SNV', 'Sin nivel', '2', NULL)
     ON CONFLICT (codigo) DO NOTHING`,
  );
  await client.query(
    `INSERT INTO public.base (id, codigo, nombre, vigente) VALUES
       ($1, 'B014LV', 'Base KIN-014 listado vigente', TRUE),
       ($2, 'B014LNV', 'Base KIN-014 listado no vigente', FALSE)`,
    [ID.baseVigente, ID.baseNoVigente],
  );

  const ats = await idTipoMovil(client, "ATS");
  const bas = await idTipoMovil(client, "BAS");
  const ava = await idTipoMovil(client, "AVA");
  const sinNivel = await idTipoMovil(client, "SNV");
  const moviles: [number, string, number, number, string, boolean][] = [
    [ID.movilDisponibleAva, "K14L-01", ava, ID.baseVigente, "disponible", true],
    [ID.movilDisponibleBas, "K14L-02", bas, ID.baseVigente, "disponible", true],
    [ID.movilDisponibleAts, "K14L-03", ats, ID.baseVigente, "disponible", true],
    [ID.movilDespachado, "K14L-04", ava, ID.baseVigente, "despachado", true],
    [ID.movilNoVigente, "K14L-05", ava, ID.baseVigente, "disponible", false],
    [ID.movilBaseNoVigente, "K14L-06", ava, ID.baseNoVigente, "disponible", true],
    [ID.movilOcupado, "K14L-07", ava, ID.baseVigente, "disponible", true],
    [ID.movilSinNivel, "K14L-08", sinNivel, ID.baseVigente, "disponible", true],
  ];
  for (const [id, numero, tipo, base, estado, vigente] of moviles) {
    await client.query(
      "INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado, vigente) VALUES ($1, $2, $3, $4, $5, $6)",
      [id, numero, tipo, base, estado, vigente],
    );
  }

  const solicitudes: [string, number, string][] = [
    [ID.solicitudAts, ats, "programada"],
    [ID.solicitudAva, ava, "programada"],
    [ID.solicitudRegistrada, ats, "registrada"],
    [ID.solicitudOcupada, ats, "despachada"],
  ];
  for (const [id, tipo, estado] of solicitudes) {
    await client.query(
      `INSERT INTO public.solicitud_traslado
         (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
          destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
       VALUES ($1, now(), 30001, $2, 30001, 30001, $3, 30001, $4, $5,
               CASE WHEN $5 = 'programada' THEN now() ELSE NULL END, now())`,
      [id, fixtures.users.operadora, fixtures.patientIds[0], tipo, estado],
    );
  }

  // Atención abierta sobre un móvil que figura disponible: el listado debe excluirlo, igual que el despacho.
  await client.query(
    `INSERT INTO public.atencion_traslado (solicitud_id, movil_id, despachador_id, estado)
     VALUES ($1, $2, $3, 'despachada')`,
    [ID.solicitudOcupada, ID.movilOcupado, fixtures.users.operadora],
  );
}

// Ejecuta como usuario real dentro de un SAVEPOINT: el fallo deshace el rol y el JWT del intento.
async function listar(
  client: PoolClient,
  usuario: string,
  solicitud: string,
): Promise<{ filas: FilaListado[]; error?: ErrorBd }> {
  await client.query("SAVEPOINT listado");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuario]);
    const { rows } = await client.query<FilaListado>("SELECT * FROM public.listar_moviles_compatibles($1)", [
      solicitud,
    ]);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT listado");
    return { filas: rows };
  } catch (caught) {
    await client.query("ROLLBACK TO SAVEPOINT listado");
    await client.query("RELEASE SAVEPOINT listado");
    return { filas: [], error: caught as ErrorBd };
  }
}

test("lista solo móviles disponibles, vigentes, en base vigente, sin atención abierta y de tipo suficiente", () =>
  transaccion(async (client) => {
    const resultado = await listar(client, fixtures.users.operadora, ID.solicitudAts);
    expect(resultado.error).toBeUndefined();
    expect(resultado.filas.map((fila) => fila.numero)).toEqual(["K14L-01", "K14L-02", "K14L-03"]);
    expect(resultado.filas[0]).toMatchObject({
      movil_id: ID.movilDisponibleAva,
      tipo_codigo: "AVA",
      base_codigo: "B014LV",
    });
  }));

test("con tipo AVA requerido, lista solo los móviles AVA disponibles", () =>
  transaccion(async (client) => {
    const resultado = await listar(client, fixtures.users.operadora, ID.solicitudAva);
    expect(resultado.error).toBeUndefined();
    expect(resultado.filas.map((fila) => fila.numero)).toEqual(["K14L-01"]);
  }));

test("rechaza una solicitud que no está programada con estado_invalido", () =>
  transaccion(async (client) => {
    const resultado = await listar(client, fixtures.users.operadora, ID.solicitudRegistrada);
    expect(resultado.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
  }));

test("rechaza una solicitud inexistente con solicitud_no_encontrada", () =>
  transaccion(async (client) => {
    const resultado = await listar(client, fixtures.users.operadora, ID.solicitudInexistente);
    expect(resultado.error).toMatchObject({ code: "P0002", message: "solicitud_no_encontrada" });
  }));

test("rechaza a un rol que no es operadora con 42501", () =>
  transaccion(async (client) => {
    const resultado = await listar(client, fixtures.users.tripulacion, ID.solicitudAts);
    expect(resultado.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
  }));
