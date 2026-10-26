// KIN-014 (#20) · CU-07 · CP-04: despacho atómico. Cada prueba corre en una transacción que termina en
// ROLLBACK: crea sus catálogos y fixtures dentro de ella y no deja filas. La concurrencia de dos sesiones
// reales vive en despacho-concurrencia.test.ts, porque necesita confirmar datos.
import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

type ErrorBd = { code?: string; message?: string };
type FilaAtencion = { id: string; numero_fat: number; estado: string; movil_id: number };
type Fotografia = {
  estadoSolicitud: string | null;
  estadoMovil: string | null;
  atenciones: number;
  tripulantes: number;
  hitos: number;
  eventosAsignacion: number;
};
type Actor = "operadora" | "tripulacion";
type Miembro = { usuario_id: string; funcion: string };
type Caso = {
  actor: Actor;
  solicitud: string;
  movil: number;
  tripulacion: () => Miembro[];
};

// Ids propios de este archivo: no chocan con los fixtures de _bootstrap (30001, 4001 y 4002).
const ID = {
  baseVigente: 30131,
  baseNoVigente: 30132,
  movilAva: 30141,
  movilBas: 30142,
  movilDespachado: 30144,
  movilNoVigente: 30145,
  movilBaseNoVigente: 30146,
  movilOcupado: 30147,
  movilSinNivel: 30148,
  movilInexistente: 30199,
  tripulanteA: "00000000-0000-4000-8000-0000000003a1",
  tripulanteB: "00000000-0000-4000-8000-0000000003a2",
  tripulanteInactivo: "00000000-0000-4000-8000-0000000003a3",
  solicitudAts: "00000000-0000-4000-8000-0000000004a1",
  solicitudAva: "00000000-0000-4000-8000-0000000004a2",
  solicitudRegistrada: "00000000-0000-4000-8000-0000000004a3",
  solicitudOcupada: "00000000-0000-4000-8000-0000000004a4",
  solicitudInexistente: "00000000-0000-4000-8000-0000000004ff",
  atencionAjena: "00000000-0000-4000-8000-0000000005ff",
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
  try {
    await limpiar();
  } finally {
    await pool.end();
  }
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
  // ATS, BAS y AVA pueden existir por la semilla: se inserta sin conflicto y se lee por código.
  await client.query(
    `INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima, nivel) VALUES
       (30111, 'ATS', 'Transporte simple', '2', 1),
       (30112, 'BAS', 'Básico', '2', 2),
       (30113, 'AVA', 'Avanzado', '2', 3),
       (30114, 'SNV', 'Sin nivel', '2', NULL)
     ON CONFLICT (codigo) DO NOTHING`,
  );
  await client.query(
    "INSERT INTO public.tipo_hito (id, codigo, orden) VALUES (30121, 'despacho', 1) ON CONFLICT (codigo) DO NOTHING",
  );
  await client.query(
    `INSERT INTO public.base (id, codigo, nombre, vigente) VALUES
       ($1, 'B014V', 'Base KIN-014 vigente', TRUE),
       ($2, 'B014NV', 'Base KIN-014 no vigente', FALSE)`,
    [ID.baseVigente, ID.baseNoVigente],
  );

  const ats = await idTipoMovil(client, "ATS");
  const bas = await idTipoMovil(client, "BAS");
  const ava = await idTipoMovil(client, "AVA");
  const sinNivel = await idTipoMovil(client, "SNV");
  const { rows: roles } = await client.query<{ id: number }>("SELECT id FROM public.rol WHERE codigo = 'tripulacion'");
  const rolTripulacion = roles[0].id;

  await client.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en) VALUES
       ($1, $4, 'Tripulante KIN-014 A', 'Personal de prueba', NULL, TRUE, now()),
       ($2, $4, 'Tripulante KIN-014 B', 'Personal de prueba', NULL, TRUE, now()),
       ($3, $4, 'Tripulante KIN-014 inactivo', 'Personal de prueba', NULL, FALSE, now())`,
    [ID.tripulanteA, ID.tripulanteB, ID.tripulanteInactivo, rolTripulacion],
  );

  const moviles: [number, string, number, number, string, boolean][] = [
    [ID.movilAva, "K14-AVA01", ava, ID.baseVigente, "disponible", true],
    [ID.movilBas, "K14-BAS01", bas, ID.baseVigente, "disponible", true],
    [ID.movilDespachado, "K14-AVA02", ava, ID.baseVigente, "despachado", true],
    [ID.movilNoVigente, "K14-AVA03", ava, ID.baseVigente, "disponible", false],
    [ID.movilBaseNoVigente, "K14-AVA04", ava, ID.baseNoVigente, "disponible", true],
    [ID.movilOcupado, "K14-AVA05", ava, ID.baseVigente, "disponible", true],
    [ID.movilSinNivel, "K14-SNV1", sinNivel, ID.baseVigente, "disponible", true],
  ];
  for (const [id, numero, tipo, base, estado, vigente] of moviles) {
    await client.query(
      "INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado, vigente) VALUES ($1, $2, $3, $4, $5, $6)",
      [id, numero, tipo, base, estado, vigente],
    );
  }

  const solicitudes: [string, number, string, boolean][] = [
    [ID.solicitudAts, ats, "programada", true],
    [ID.solicitudAva, ava, "programada", true],
    [ID.solicitudRegistrada, ats, "registrada", false],
    [ID.solicitudOcupada, ats, "despachada", false],
  ];
  for (const [id, tipo, estado, conFecha] of solicitudes) {
    await client.query(
      `INSERT INTO public.solicitud_traslado
         (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
          destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
       VALUES ($1, now(), 30001, $2, 30001, 30001, $3, 30001, $4, $5,
               CASE WHEN $6 THEN now() ELSE NULL END, now())`,
      [id, fixtures.users.operadora, fixtures.patientIds[0], tipo, estado, conFecha],
    );
  }

  // Atención abierta sobre un móvil que figura disponible: solo el chequeo NOT EXISTS de la RPC la detecta.
  await client.query(
    `INSERT INTO public.atencion_traslado (solicitud_id, movil_id, despachador_id, estado)
     VALUES ($1, $2, $3, 'despachada')`,
    [ID.solicitudOcupada, ID.movilOcupado, fixtures.users.operadora],
  );
}

// Ejecuta como usuario real: el SAVEPOINT aísla el fallo y deshace el rol y el JWT del intento, así la
// transacción de la prueba sigue usable para leer el estado.
async function comoUsuario(
  client: PoolClient,
  usuario: string,
  sql: string,
  params: unknown[],
): Promise<{ filas: Record<string, unknown>[]; rowCount: number | null; error?: ErrorBd }> {
  await client.query("SAVEPOINT como_usuario");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuario]);
    const resultado = await client.query(sql, params);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT como_usuario");
    return { filas: resultado.rows, rowCount: resultado.rowCount };
  } catch (caught) {
    await client.query("ROLLBACK TO SAVEPOINT como_usuario");
    await client.query("RELEASE SAVEPOINT como_usuario");
    return { filas: [], rowCount: null, error: caught as ErrorBd };
  }
}

function despachar(
  client: PoolClient,
  usuario: string,
  solicitud: string,
  movil: number,
  tripulacion: Miembro[],
): ReturnType<typeof comoUsuario> {
  return comoUsuario(client, usuario, "SELECT * FROM public.despachar_solicitud($1, $2, $3::jsonb)", [
    solicitud,
    movil,
    JSON.stringify(tripulacion),
  ]);
}

// Solo tango y charly: la dotación mínima del catálogo es 2 y el Informe exige TENS (tango) y conductor (charly).
const tripulacionValida = (): Miembro[] => [
  { usuario_id: ID.tripulanteA, funcion: "tango" },
  { usuario_id: ID.tripulanteB, funcion: "charly" },
];

async function fotografia(client: PoolClient, solicitud: string, movil: number): Promise<Fotografia> {
  const { rows } = await client.query<Fotografia>(
    `SELECT
       (SELECT estado FROM public.solicitud_traslado WHERE id = $1) AS "estadoSolicitud",
       (SELECT estado FROM public.movil WHERE id = $2) AS "estadoMovil",
       (SELECT count(*)::int FROM public.atencion_traslado WHERE solicitud_id = $1) AS atenciones,
       (SELECT count(*)::int FROM public.tripulante_atencion AS t
          JOIN public.atencion_traslado AS a ON a.id = t.atencion_id
          WHERE a.solicitud_id = $1) AS tripulantes,
       (SELECT count(*)::int FROM public.hito_atencion AS h
          JOIN public.atencion_traslado AS a ON a.id = h.atencion_id
          WHERE a.solicitud_id = $1) AS hitos,
       (SELECT count(*)::int FROM public.evento
          WHERE agregado = 'solicitud_traslado' AND agregado_id = $1
            AND tipo = 'asignar_movil') AS "eventosAsignacion"`,
    [solicitud, movil],
  );
  return rows[0];
}

async function rechazaSinEfectos(client: PoolClient, caso: Caso, esperado: ErrorBd): Promise<void> {
  const antes = await fotografia(client, caso.solicitud, caso.movil);
  const resultado = await despachar(
    client,
    fixtures.users[caso.actor],
    caso.solicitud,
    caso.movil,
    caso.tripulacion(),
  );
  expect(resultado.error).toMatchObject(esperado);
  expect(await fotografia(client, caso.solicitud, caso.movil)).toEqual(antes);
}

test("despacha en una transacción: atención, tripulación, hito, eventos y estados", () =>
  transaccion(async (client) => {
    const antes = await fotografia(client, ID.solicitudAts, ID.movilAva);
    expect(antes).toMatchObject({ estadoSolicitud: "programada", estadoMovil: "disponible", atenciones: 0 });

    const resultado = await despachar(
      client,
      fixtures.users.operadora,
      ID.solicitudAts,
      ID.movilAva,
      tripulacionValida(),
    );

    expect(resultado.error).toBeUndefined();
    const atencion = resultado.filas[0] as FilaAtencion;
    expect(atencion).toMatchObject({ estado: "despachada", movil_id: ID.movilAva });
    expect(atencion.numero_fat).toBeGreaterThanOrEqual(10001);

    const despues = await fotografia(client, ID.solicitudAts, ID.movilAva);
    expect(despues).toMatchObject({
      estadoSolicitud: "despachada",
      estadoMovil: "despachado",
      atenciones: 1,
      tripulantes: 2,
      hitos: 1,
      eventosAsignacion: 1,
    });

    const hito = await client.query<{ tipo: string; agregado: string; evento_id: string }>(
      `SELECT tipo.codigo AS tipo, e.agregado, e.id AS evento_id
       FROM public.hito_atencion AS h
       JOIN public.tipo_hito AS tipo ON tipo.id = h.tipo_hito_id
       JOIN public.evento AS e ON e.id = h.evento_id
       WHERE h.atencion_id = $1`,
      [atencion.id],
    );
    expect(hito.rows).toEqual([{ tipo: "despacho", agregado: "atencion", evento_id: expect.any(String) }]);

    const cronologia = await client.query<{ asignacion_antes_de_despacho: boolean }>(
      `SELECT asignacion.ocurrido_en < despacho.ocurrido_en AS asignacion_antes_de_despacho
       FROM public.evento AS asignacion
       JOIN public.atencion_traslado AS atencion
         ON atencion.solicitud_id = asignacion.agregado_id
       JOIN public.evento AS despacho
         ON despacho.agregado = 'atencion' AND despacho.agregado_id = atencion.id
       WHERE asignacion.agregado = 'solicitud_traslado'
         AND asignacion.agregado_id = $1
         AND asignacion.tipo = 'asignar_movil'
         AND despacho.tipo = 'hito_despacho'`,
      [ID.solicitudAts],
    );
    expect(cronologia.rows).toEqual([{ asignacion_antes_de_despacho: true }]);

    // El evento del hito es append-only: el UPDATE de la operadora no afecta filas y el tipo queda intacto.
    const mutacion = await comoUsuario(
      client,
      fixtures.users.operadora,
      "UPDATE public.evento SET tipo = 'manipulado' WHERE id = $1",
      [hito.rows[0].evento_id],
    );
    expect(mutacion.error).toBeUndefined();
    expect(mutacion.rowCount).toBe(0);
    const tipoEvento = await client.query<{ tipo: string }>("SELECT tipo FROM public.evento WHERE id = $1", [
      hito.rows[0].evento_id,
    ]);
    expect(tipoEvento.rows).toEqual([{ tipo: "hito_despacho" }]);
  }));

// Cada rechazo deja la solicitud, el móvil, la atención, la tripulación, el hito y los eventos como estaban.
const RECHAZOS: [string, Caso, ErrorBd][] = [
  [
    "rechaza un despacho de rol ajeno sin efectos",
    { actor: "tripulacion", solicitud: ID.solicitudAts, movil: ID.movilAva, tripulacion: tripulacionValida },
    { code: "42501", message: "rol_no_autorizado" },
  ],
  [
    "rechaza una solicitud que no está programada con estado_invalido",
    { actor: "operadora", solicitud: ID.solicitudRegistrada, movil: ID.movilAva, tripulacion: tripulacionValida },
    { code: "P0001", message: "estado_invalido" },
  ],
  [
    "rechaza una solicitud inexistente con solicitud_no_encontrada",
    { actor: "operadora", solicitud: ID.solicitudInexistente, movil: ID.movilAva, tripulacion: tripulacionValida },
    { code: "P0002", message: "solicitud_no_encontrada" },
  ],
  [
    "rechaza un móvil inexistente con movil_no_encontrado",
    { actor: "operadora", solicitud: ID.solicitudAts, movil: ID.movilInexistente, tripulacion: tripulacionValida },
    { code: "P0002", message: "movil_no_encontrado" },
  ],
  [
    "rechaza un móvil no vigente con movil_no_vigente",
    { actor: "operadora", solicitud: ID.solicitudAts, movil: ID.movilNoVigente, tripulacion: tripulacionValida },
    { code: "P0001", message: "movil_no_vigente" },
  ],
  [
    "rechaza un móvil en base no vigente con base_no_vigente (D-31)",
    { actor: "operadora", solicitud: ID.solicitudAts, movil: ID.movilBaseNoVigente, tripulacion: tripulacionValida },
    { code: "P0001", message: "base_no_vigente" },
  ],
  [
    "rechaza un móvil de tipo inferior al requerido con tipo_movil_insuficiente",
    { actor: "operadora", solicitud: ID.solicitudAva, movil: ID.movilBas, tripulacion: tripulacionValida },
    { code: "P0001", message: "tipo_movil_insuficiente" },
  ],
  [
    "rechaza una tripulación vacía con tripulacion_requerida",
    { actor: "operadora", solicitud: ID.solicitudAts, movil: ID.movilAva, tripulacion: () => [] },
    { code: "P0001", message: "tripulacion_requerida" },
  ],
  [
    "rechaza un miembro repetido con tripulante_duplicado",
    {
      actor: "operadora",
      solicitud: ID.solicitudAts,
      movil: ID.movilAva,
      tripulacion: () => [
        { usuario_id: ID.tripulanteA, funcion: "tango" },
        { usuario_id: ID.tripulanteA, funcion: "charly" },
      ],
    },
    { code: "P0001", message: "tripulante_duplicado" },
  ],
  [
    "rechaza un miembro que no tiene rol de tripulación con tripulante_invalido",
    {
      actor: "operadora",
      solicitud: ID.solicitudAts,
      movil: ID.movilAva,
      tripulacion: () => [
        { usuario_id: fixtures.users.operadora, funcion: "tango" },
        { usuario_id: ID.tripulanteB, funcion: "charly" },
      ],
    },
    { code: "P0001", message: "tripulante_invalido" },
  ],
  [
    "rechaza un miembro inactivo con tripulante_invalido",
    {
      actor: "operadora",
      solicitud: ID.solicitudAts,
      movil: ID.movilAva,
      tripulacion: () => [
        { usuario_id: ID.tripulanteA, funcion: "tango" },
        { usuario_id: ID.tripulanteInactivo, funcion: "charly" },
      ],
    },
    { code: "P0001", message: "tripulante_invalido" },
  ],
  [
    "rechaza una tripulación sin charly con dotacion_insuficiente",
    {
      actor: "operadora",
      solicitud: ID.solicitudAts,
      movil: ID.movilAva,
      tripulacion: () => [
        { usuario_id: ID.tripulanteA, funcion: "tango" },
        { usuario_id: ID.tripulanteB, funcion: "otro" },
      ],
    },
    { code: "P0001", message: "dotacion_insuficiente" },
  ],
  [
    "rechaza una tripulación menor a la dotación mínima con dotacion_insuficiente",
    {
      actor: "operadora",
      solicitud: ID.solicitudAts,
      movil: ID.movilAva,
      tripulacion: () => [{ usuario_id: ID.tripulanteA, funcion: "tango" }],
    },
    { code: "P0001", message: "dotacion_insuficiente" },
  ],
  [
    "rechaza un móvil ya despachado con movil_no_disponible",
    { actor: "operadora", solicitud: ID.solicitudAts, movil: ID.movilDespachado, tripulacion: tripulacionValida },
    { code: "P0001", message: "movil_no_disponible" },
  ],
  [
    "rechaza un móvil que figura disponible pero tiene atención abierta con movil_no_disponible",
    { actor: "operadora", solicitud: ID.solicitudAva, movil: ID.movilOcupado, tripulacion: tripulacionValida },
    { code: "P0001", message: "movil_no_disponible" },
  ],
  [
    "rechaza un móvil de tipo sin nivel en el catálogo con tipo_movil_desconocido",
    { actor: "operadora", solicitud: ID.solicitudAts, movil: ID.movilSinNivel, tripulacion: tripulacionValida },
    { code: "P0001", message: "tipo_movil_desconocido" },
  ],
];

for (const [nombre, caso, esperado] of RECHAZOS) {
  test(nombre, () => transaccion((client) => rechazaSinEfectos(client, caso, esperado)));
}

test("bloquea el INSERT directo de atención a la operadora (D-67)", () =>
  transaccion(async (client) => {
    const antes = await fotografia(client, ID.solicitudAts, ID.movilAva);
    const resultado = await comoUsuario(
      client,
      fixtures.users.operadora,
      `INSERT INTO public.atencion_traslado (solicitud_id, movil_id, despachador_id, estado)
       VALUES ($1, $2, $3, 'despachada')`,
      [ID.solicitudAts, ID.movilAva, fixtures.users.operadora],
    );
    expect(resultado.error).toMatchObject({ code: "42501" });
    expect(await fotografia(client, ID.solicitudAts, ID.movilAva)).toEqual(antes);
  }));

test("bloquea el INSERT directo de tripulación a la operadora (D-67)", () =>
  transaccion(async (client) => {
    const resultado = await comoUsuario(
      client,
      fixtures.users.operadora,
      "INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion) VALUES ($1, $2, 'tango')",
      [ID.atencionAjena, ID.tripulanteA],
    );
    expect(resultado.error).toMatchObject({ code: "42501" });
  }));

test("bloquea el UPDATE directo de la solicitud a despachada con despacho_requiere_rpc (D-67)", () =>
  transaccion(async (client) => {
    const antes = await fotografia(client, ID.solicitudAts, ID.movilAva);
    const resultado = await comoUsuario(
      client,
      fixtures.users.operadora,
      "UPDATE public.solicitud_traslado SET estado = 'despachada' WHERE id = $1",
      [ID.solicitudAts],
    );
    expect(resultado.error).toMatchObject({ code: "P0001", message: "despacho_requiere_rpc" });
    expect(await fotografia(client, ID.solicitudAts, ID.movilAva)).toEqual(antes);
  }));
