import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MILESTONE_TYPES } from "../../src/db/enums";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

type DbError = { code: string; message: string };
type Context = {
  client: PoolClient;
  attention: string;
  unassignedAttention: string;
};

const timestamp = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0018-4000-8000-000000000100";
const driverId = "00000000-0018-4000-8000-000000000101";

const uuid = (indice: number): string =>
  `00000000-0018-4000-8000-${String(indice).padStart(12, "0")}`;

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

async function asUser(
  client: PoolClient,
  input: { user: string | null; role?: "authenticated" | "anon"; sql: string; values: unknown[] },
) {
  await client.query("SAVEPOINT sync_actor");
  try {
    await client.query(`SET LOCAL ROLE ${input.role ?? "authenticated"}`);
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [input.user ?? ""]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT sync_actor");
    return { rows: result.rows, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT sync_actor");
    await client.query("RELEASE SAVEPOINT sync_actor");
    return { rows: [], error: error as DbError };
  }
}

async function transaction(action: (context: Context) => Promise<void>): Promise<void> {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const types = await client.query<{ id: number }>(
      "SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'",
    );
    await client.query(
      `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, activo, creado_en)
       VALUES ($1, 3, 'Conductor sintético KIN-018', 'Personal sintético', true, $2)`,
      [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente)
       VALUES (30182, 'B18', 'Base sintética KIN-018', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES (30181, 'K18-001', $1, 30182, 'disponible')`,
      [types.rows[0].id],
    );
    await client.query(
      `INSERT INTO public.solicitud_traslado
       (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
        paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
       VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, $5, 'programada', $2, $2)`,
      [requestId, timestamp, fixtures.users.operadora, fixtures.patientIds[0], types.rows[0].id],
    );
    const crew = [
      { usuario_id: fixtures.users.tripulacion, funcion: "tango" },
      { usuario_id: driverId, funcion: "charly" },
    ];
    const dispatched = await asUser(client, {
      user: fixtures.users.operadora,
      sql: "SELECT * FROM public.despachar_solicitud($1, $2::smallint, $3::jsonb)",
      values: [requestId, 30181, JSON.stringify(crew)],
    });
    expect(dispatched.error).toBeUndefined();
    const attention = dispatched.rows[0].id as string;

    await action({
      client,
      attention,
      unassignedAttention: fixtures.attentionIds[1],
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function snapshot(context: Context) {
  const { rows } = await context.client.query(
    `SELECT a.estado AS atencion, s.estado AS solicitud,
      (SELECT count(*)::int FROM public.hito_atencion WHERE atencion_id = a.id) AS hitos,
      (SELECT count(*)::int FROM public.preparacion_atencion WHERE atencion_id = a.id) AS preparaciones,
      (SELECT count(*)::int FROM public.documento_atencion WHERE atencion_id = a.id) AS documentos,
      (SELECT count(*)::int FROM public.evento WHERE agregado_id IN (a.id, s.id)) AS eventos
     FROM public.atencion_traslado a
     JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
     WHERE a.id = $1`,
    [context.attention],
  );
  return rows[0];
}

function callSync(
  context: Context,
  eventos: unknown,
  user: string | null = fixtures.users.tripulacion,
  role: "authenticated" | "anon" = "authenticated",
) {
  return asUser(context.client, {
    user,
    role,
    sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
    values: [JSON.stringify(eventos)],
  });
}

describe("public.sincronizar_eventos (KIN-018, CU-22, CP-09, N117-03)", () => {
  it("sincroniza hitos y checklists y responde duplicado en el segundo envío sin crear filas nuevas (CP-09)", () =>
    transaction(async (context) => {
      const lote = [
        {
          id: uuid(1),
          usuarioId: fixtures.users.tripulacion,
          agregado: "atencion",
          agregadoId: context.attention,
          tipo: "hito_salida",
          ocurridoEn: timestamp,
          datos: { tipoHito: "salida" },
        },
        {
          id: uuid(2),
          usuarioId: fixtures.users.tripulacion,
          agregado: "atencion",
          agregadoId: context.attention,
          tipo: "checklist_marcado",
          ocurridoEn: timestamp,
          datos: { tipo: "preparacion", itemId: 1 },
        },
        {
          id: uuid(3),
          usuarioId: fixtures.users.tripulacion,
          agregado: "atencion",
          agregadoId: context.attention,
          tipo: "checklist_marcado",
          ocurridoEn: timestamp,
          datos: { tipo: "documento", itemId: 1 },
        },
      ];

      const primero = await callSync(context, lote);
      expect(primero.error).toBeUndefined();
      expect(primero.rows[0]?.respuesta).toEqual({
        resultados: [
          { id: uuid(1), estado: "aceptado" },
          { id: uuid(2), estado: "aceptado" },
          { id: uuid(3), estado: "aceptado" },
        ],
      });

      const trasPrimero = await snapshot(context);
      expect(trasPrimero).toMatchObject({
        atencion: "en_curso",
        solicitud: "en_curso",
        hitos: 2,
        preparaciones: 1,
        documentos: 1,
      });

      // CP-09: Enviar el mismo lote dos veces -> segunda respuesta 'duplicado', sin filas nuevas.
      const segundo = await callSync(context, lote);
      expect(segundo.error).toBeUndefined();
      expect(segundo.rows[0]?.respuesta).toEqual({
        resultados: [
          { id: uuid(1), estado: "duplicado" },
          { id: uuid(2), estado: "duplicado" },
          { id: uuid(3), estado: "duplicado" },
        ],
      });
      expect(await snapshot(context)).toEqual(trasPrimero);
    }));

  it("marca en_revision y no sobrescribe cuando un UUID existente llega con contenido distinto", () =>
    transaction(async (context) => {
      const original = {
        id: uuid(10),
        usuarioId: fixtures.users.tripulacion,
        agregado: "atencion",
        agregadoId: context.attention,
        tipo: "hito_salida",
        ocurridoEn: timestamp,
        datos: { tipoHito: "salida" },
      };

      const alta = await callSync(context, [original]);
      expect(alta.error).toBeUndefined();
      const estadoOriginal = await snapshot(context);

      const divergente = {
        ...original,
        ocurridoEn: new Date(Date.parse(timestamp) + 1_000).toISOString(),
      };
      const reenvio = await callSync(context, [divergente]);
      expect(reenvio.error).toBeUndefined();
      expect(reenvio.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(10), estado: "en_revision" }],
      });

      expect(await snapshot(context)).toEqual(estadoOriginal);
      const { rows } = await context.client.query<{ datos: Record<string, unknown> }>(
        "SELECT datos FROM public.evento WHERE id = $1",
        [uuid(10)],
      );
      expect(rows[0]?.datos).toEqual({ tipo_hito: "salida" });

      const reenvioAtencionAjena = await callSync(context, [
        { ...original, agregadoId: context.unassignedAttention },
      ]);
      expect(reenvioAtencionAjena.error).toMatchObject({
        code: "42501",
        message: "rol_no_autorizado",
      });

      const reenvioAtencionInexistente = await callSync(context, [
        { ...original, agregadoId: uuid(999) },
      ]);
      expect(reenvioAtencionInexistente.error).toMatchObject({
        code: "P0002",
        message: "atencion_no_encontrada",
      });

      const reenvioPayloadInvalido = await callSync(context, [
        { ...original, agregado: "solicitud" },
      ]);
      expect(reenvioPayloadInvalido.error).toMatchObject({
        code: "P0001",
        message: "dato_invalido",
      });

      await context.client.query(
        "UPDATE public.atencion_traslado SET estado = 'cerrada' WHERE id = $1",
        [context.attention],
      );
      const reenvioCerrada = await callSync(context, [original]);
      expect(reenvioCerrada.error).toBeUndefined();
      expect(reenvioCerrada.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(10), estado: "duplicado" }],
      });
    }));

  it("compara datos del evento asociado cuando el UUID colisiona con hito_atencion registrado por vía directa", () =>
    transaction(async (context) => {
      const hitoDirectoId = uuid(20);
      const insercionDirecta = await asUser(context.client, {
        user: fixtures.users.tripulacion,
        sql: `INSERT INTO public.hito_atencion (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por)
              VALUES ($1, $2, (SELECT id FROM public.tipo_hito WHERE codigo = 'salida'), $3, $4)`,
        values: [hitoDirectoId, context.attention, timestamp, fixtures.users.tripulacion],
      });
      expect(insercionDirecta.error).toBeUndefined();

      const reenvioIdentico = await callSync(context, [
        {
          id: hitoDirectoId,
          usuarioId: fixtures.users.tripulacion,
          agregado: "atencion",
          agregadoId: context.attention,
          tipo: "hito_salida",
          ocurridoEn: timestamp,
          datos: { tipo_hito: "salida" },
        },
      ]);
      expect(reenvioIdentico.error).toBeUndefined();
      expect(reenvioIdentico.rows[0]?.respuesta).toEqual({
        resultados: [{ id: hitoDirectoId, estado: "duplicado" }],
      });

      const reenvioDivergente = await callSync(context, [
        {
          id: hitoDirectoId,
          usuarioId: fixtures.users.tripulacion,
          agregado: "atencion",
          agregadoId: context.attention,
          tipo: "hito_salida",
          ocurridoEn: new Date(Date.parse(timestamp) + 1_000).toISOString(),
          datos: { tipo_hito: "salida" },
        },
      ]);
      expect(reenvioDivergente.error).toBeUndefined();
      expect(reenvioDivergente.rows[0]?.respuesta).toEqual({
        resultados: [{ id: hitoDirectoId, estado: "en_revision" }],
      });

      const reenvioConClaveAjena = await callSync(context, [
        {
          id: hitoDirectoId,
          usuarioId: fixtures.users.tripulacion,
          agregado: "atencion",
          agregadoId: context.attention,
          tipo: "hito_salida",
          ocurridoEn: timestamp,
          datos: { tipo_hito: "salida", extra: "alterado" },
        },
      ]);
      expect(reenvioConClaveAjena.error).toMatchObject({
        code: "P0001",
        message: "dato_invalido",
      });
    }));

  it("rechaza datos con claves ajenas al tipo de evento y no persiste nada", () =>
    transaction(async (context) => {
      const antes = await snapshot(context);
      const conTextoLibre = {
        id: uuid(700),
        usuarioId: fixtures.users.tripulacion,
        agregado: "atencion",
        agregadoId: context.attention,
        tipo: "hito_salida",
        ocurridoEn: timestamp,
        datos: { tipoHito: "salida", nota: "texto libre" },
      };
      const rechazo = await callSync(context, [conTextoLibre]);
      expect(rechazo.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
      expect(await snapshot(context)).toEqual(antes);
    }));

  it("rechaza checklist sin tipo en datos y no altera documento_atencion ni preparacion_atencion", () =>
    transaction(async (context) => {
      const antes = await snapshot(context);
      const sinTipo = {
        id: uuid(710),
        usuarioId: fixtures.users.tripulacion,
        agregado: "atencion",
        agregadoId: context.attention,
        tipo: "checklist_marcado",
        ocurridoEn: timestamp,
        datos: { itemId: 3 },
      };
      const rechazo = await callSync(context, [sinTipo]);
      expect(rechazo.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
      const despues = await snapshot(context);
      expect(despues.preparaciones).toBe(antes.preparaciones);
      expect(despues.documentos).toBe(antes.documentos);
      expect(despues).toEqual(antes);
    }));

  it("rechaza tipo hito con prefijo invalido como hitoXsalida", () =>
    transaction(async (context) => {
      const antes = await snapshot(context);
      const hitoInvalido = {
        id: uuid(720),
        usuarioId: fixtures.users.tripulacion,
        agregado: "atencion",
        agregadoId: context.attention,
        tipo: "hitoXsalida",
        ocurridoEn: timestamp,
        datos: { tipoHito: "salida" },
      };
      const rechazo = await callSync(context, [hitoInvalido]);
      expect(rechazo.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
      expect(await snapshot(context)).toEqual(antes);
    }));

  it("acepta un lote de 50 eventos válidos en una sola transacción y rechaza 51 con 0 efectos", () =>
    transaction(async (context) => {
      const hitos = MILESTONE_TYPES.slice(1).map((codigo, idx) => ({
        id: uuid(100 + idx),
        usuarioId: fixtures.users.tripulacion,
        agregado: "atencion",
        agregadoId: context.attention,
        tipo: `hito_${codigo}`,
        ocurridoEn: new Date(Date.parse(timestamp) + idx * 1_000).toISOString(),
        datos: { tipoHito: codigo },
      }));
      const preparaciones = Array.from({ length: 11 }, (_, idx) => ({
        id: uuid(200 + idx),
        usuarioId: fixtures.users.tripulacion,
        agregado: "atencion",
        agregadoId: context.attention,
        tipo: "checklist_marcado",
        ocurridoEn: timestamp,
        datos: { tipo: "preparacion", itemId: idx + 1 },
      }));
      const documentos = Array.from({ length: 16 }, (_, idx) => ({
        id: uuid(300 + idx),
        usuarioId: fixtures.users.tripulacion,
        agregado: "atencion",
        agregadoId: context.attention,
        tipo: "checklist_marcado",
        ocurridoEn: timestamp,
        datos: { tipo: "documento", itemId: idx + 1 },
      }));
      const desmarcados = Array.from({ length: 15 }, (_, idx) => ({
        id: uuid(400 + idx),
        usuarioId: fixtures.users.tripulacion,
        agregado: "atencion",
        agregadoId: context.attention,
        tipo: "checklist_desmarcado",
        ocurridoEn: timestamp,
        datos: { tipo: "documento", itemId: idx + 1 },
      }));

      const cincuenta = [...hitos, ...preparaciones, ...documentos, ...desmarcados];
      expect(cincuenta).toHaveLength(50);

      const antes = await snapshot(context);
      const cincuentaYUno = [
        ...cincuenta,
        {
          id: uuid(500),
          usuarioId: fixtures.users.tripulacion,
          agregado: "atencion",
          agregadoId: context.attention,
          tipo: "checklist_desmarcado",
          ocurridoEn: timestamp,
          datos: { tipo: "documento", itemId: 16 },
        },
      ];
      const rechazado = await callSync(context, cincuentaYUno);
      expect(rechazado.error).toMatchObject({ code: "P0001", message: "lote_invalido" });
      expect(await snapshot(context)).toEqual(antes);

      const aceptado = await callSync(context, cincuenta);
      expect(aceptado.error).toBeUndefined();
      expect(aceptado.rows[0]?.respuesta.resultados).toHaveLength(50);
      expect(
        aceptado.rows[0]?.respuesta.resultados.every(
          (r: { estado: string }) => r.estado === "aceptado",
        ),
      ).toBe(true);
      expect(await snapshot(context)).toMatchObject({
        atencion: "entregada",
        solicitud: "entregada",
        hitos: 9,
        preparaciones: 11,
        documentos: 1,
      });
    }));

  it("revierte todo el lote (0 efectos parciales) si el segundo evento falla por orden, estado, rol o usuarioId", () =>
    transaction(async (context) => {
      const antes = await snapshot(context);
      const eventoValido = {
        id: uuid(601),
        usuarioId: fixtures.users.tripulacion,
        agregado: "atencion",
        agregadoId: context.attention,
        tipo: "hito_salida",
        ocurridoEn: timestamp,
        datos: { tipoHito: "salida" },
      };

      const loteFueraDeOrden = [
        eventoValido,
        {
          ...eventoValido,
          id: uuid(602),
          tipo: "hito_entrega",
          datos: { tipoHito: "entrega" },
        },
      ];
      const errOrden = await callSync(context, loteFueraDeOrden);
      expect(errOrden.error).toMatchObject({ code: "P0001", message: "hito_fuera_de_orden" });
      expect(await snapshot(context)).toEqual(antes);

      const loteUsuarioAjeno = [
        eventoValido,
        {
          ...eventoValido,
          id: uuid(603),
          usuarioId: fixtures.users.operadora,
          tipo: "hito_recepcion",
          datos: { tipoHito: "recepcion" },
        },
      ];
      const errUsuario = await callSync(context, loteUsuarioAjeno);
      expect(errUsuario.error).toMatchObject({ code: "42501", message: "usuario_no_coincide" });
      expect(await snapshot(context)).toEqual(antes);

      const loteNoAsignada = [
        eventoValido,
        {
          ...eventoValido,
          id: uuid(604),
          agregadoId: context.unassignedAttention,
        },
      ];
      const errAsignacion = await callSync(context, loteNoAsignada);
      expect(errAsignacion.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
      expect(await snapshot(context)).toEqual(antes);

      const errRol = await callSync(context, [eventoValido], fixtures.users.operadora);
      expect(errRol.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
      expect(await snapshot(context)).toEqual(antes);

      const errAnon = await callSync(context, [eventoValido], null, "anon");
      expect(errAnon.error?.code).toBe("42501");
      expect(await snapshot(context)).toEqual(antes);
    }));
});
