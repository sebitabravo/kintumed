import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

// KIN-025 (#31): cierre de la atención (CU-21, CU-23, Fig. 9 y 10, RF-38, D-106) contra Postgres real.

type DbError = { code: string; message: string };
type Context = { client: PoolClient; attention: string; unassignedAttention: string };

const timestamp = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0025-4000-8000-000000000300";
const driverId = "00000000-0025-4000-8000-000000000301";
const movilId = 30251;

const uuid = (indice: number): string =>
  `00000000-0025-4000-8000-${String(indice).padStart(12, "0")}`;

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
  input: { user: string | null; sql: string; values: unknown[] },
) {
  await client.query("SAVEPOINT cierre_actor");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [input.user ?? ""]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT cierre_actor");
    return { rows: result.rows, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT cierre_actor");
    await client.query("RELEASE SAVEPOINT cierre_actor");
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
       VALUES ($1, 3, 'Conductor sintético KIN-025', 'Personal sintético', true, $2)`,
      [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente)
       VALUES (30252, 'B25', 'Base sintética KIN-025', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES ($1, 'K25-001', $2, 30252, 'disponible')`,
      [movilId, types.rows[0].id],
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
      values: [requestId, movilId, JSON.stringify(crew)],
    });
    expect(dispatched.error).toBeUndefined();

    await action({
      client,
      attention: dispatched.rows[0].id as string,
      unassignedAttention: fixtures.attentionIds[1],
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

function evento(indice: number, context: Context, tipo: string, datos: Record<string, unknown> = {}) {
  return {
    id: uuid(indice),
    usuarioId: fixtures.users.tripulacion,
    agregado: "atencion",
    agregadoId: context.attention,
    tipo,
    ocurridoEn: timestamp,
    datos,
  };
}

const hito = (indice: number, context: Context, codigo: string) =>
  evento(indice, context, `hito_${codigo}`, { tipoHito: codigo });

const ENTREGA = {
  recintoId: 9001,
  receptorNombre: "Ana Sintética",
  receptorCargo: "Enfermera sintética",
  conforme: true,
};

function callSync(context: Context, eventos: unknown, user: string | null = fixtures.users.tripulacion) {
  return asUser(context.client, {
    user,
    sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
    values: [JSON.stringify(eventos)],
  });
}

async function sync(context: Context, eventos: unknown[]): Promise<void> {
  const respuesta = await callSync(context, eventos);
  expect(respuesta.error).toBeUndefined();
}

const HASTA_ENTREGA = ["salida", "recepcion", "transporte", "llegada", "entrega"] as const;
const REGRESO = ["regreso", "en_base"] as const;

// Lleva la atención a `entregada` con control, entrega y regreso, sin registrar `disponible`.
async function prepararHastaEnBase(context: Context, opciones: { control?: boolean } = {}): Promise<void> {
  if (opciones.control !== false) {
    await sync(context, [evento(1, context, "control_signos", { glasgow: 14, sat: 96 })]);
  }
  await sync(context, HASTA_ENTREGA.map((codigo, i) => hito(10 + i, context, codigo)));
  await sync(context, [evento(20, context, "entrega", ENTREGA)]);
  await sync(context, REGRESO.map((codigo, i) => hito(30 + i, context, codigo)));
}

const disponible = (context: Context) => hito(40, context, "disponible");
const cerrar = (indice: number, context: Context) => evento(indice, context, "cerrar_atencion");

async function estadoActual(context: Context) {
  const { rows } = await context.client.query(
    `SELECT a.estado AS atencion, a.cerrada_en, s.estado AS solicitud, s.clave_id, s.clave_final_id,
            m.estado AS movil,
            (SELECT count(*)::int FROM public.evento WHERE agregado_id IN (a.id, s.id)) AS eventos
     FROM public.atencion_traslado a
     JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
     JOIN public.movil m ON m.id = a.movil_id
     WHERE a.id = $1`,
    [context.attention],
  );
  return rows[0];
}

async function tiposDeEvento(context: Context, agregadoId: string): Promise<string[]> {
  const { rows } = await context.client.query<{ tipo: string }>(
    "SELECT tipo FROM public.evento WHERE agregado_id = $1 ORDER BY recibido_en, tipo",
    [agregadoId],
  );
  return rows.map(({ tipo }) => tipo);
}

describe("cierre de la atención (KIN-025, CU-21, Fig. 9)", () => {
  it("cierra atención y solicitud con la clave final igual a la clave de la solicitud (D-106)", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      await sync(context, [disponible(context)]);

      const respuesta = await callSync(context, [cerrar(50, context)]);
      expect(respuesta.error).toBeUndefined();
      expect(respuesta.rows[0]?.respuesta).toEqual({ resultados: [{ id: uuid(50), estado: "aceptado" }] });

      const estado = await estadoActual(context);
      expect(estado).toMatchObject({ atencion: "cerrada", solicitud: "cerrada", movil: "disponible" });
      expect(estado.cerrada_en).toBeInstanceOf(Date);
      expect(estado.clave_final_id).toBe(estado.clave_id);

      expect(await tiposDeEvento(context, context.attention)).toContain("cerrar_atencion");
      expect(await tiposDeEvento(context, requestId)).toContain("cerrar");
      const evento50 = await context.client.query("SELECT tipo FROM public.evento WHERE id = $1", [uuid(50)]);
      expect(evento50.rows).toEqual([{ tipo: "cerrar_atencion" }]);
    }));

  it("libera el móvil al registrar disponible y permite un despacho posterior al mismo móvil", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      expect((await estadoActual(context)).movil).toBe("despachado");

      await sync(context, [disponible(context)]);
      expect(await estadoActual(context)).toMatchObject({ atencion: "entregada", movil: "disponible" });
      expect(await tiposDeEvento(context, context.attention)).toContain("liberar_movil");

      const segunda = "00000000-0025-4000-8000-000000000310";
      const types = await context.client.query<{ id: number }>(
        "SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'",
      );
      await context.client.query(
        `INSERT INTO public.solicitud_traslado
         (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
          paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
         VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, $5, 'programada', $2, $2)`,
        [segunda, timestamp, fixtures.users.operadora, fixtures.patientIds[1], types.rows[0].id],
      );
      const lista = await asUser(context.client, {
        user: fixtures.users.operadora,
        sql: "SELECT movil_id FROM public.listar_moviles_compatibles($1)",
        values: [segunda],
      });
      expect(lista.rows.map(({ movil_id }) => movil_id)).toContain(movilId);

      const crew = [
        { usuario_id: fixtures.users.tripulacion, funcion: "tango" },
        { usuario_id: driverId, funcion: "charly" },
      ];
      const despacho = await asUser(context.client, {
        user: fixtures.users.operadora,
        sql: "SELECT * FROM public.despachar_solicitud($1, $2::smallint, $3::jsonb)",
        values: [segunda, movilId, JSON.stringify(crew)],
      });
      expect(despacho.error).toBeUndefined();
    }));

  it("mantiene ocupado el móvil mientras no se registre disponible (D-68)", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      const segunda = "00000000-0025-4000-8000-000000000311";
      const types = await context.client.query<{ id: number }>(
        "SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'",
      );
      await context.client.query(
        `INSERT INTO public.solicitud_traslado
         (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
          paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
         VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, $5, 'programada', $2, $2)`,
        [segunda, timestamp, fixtures.users.operadora, fixtures.patientIds[1], types.rows[0].id],
      );
      const lista = await asUser(context.client, {
        user: fixtures.users.operadora,
        sql: "SELECT movil_id FROM public.listar_moviles_compatibles($1)",
        values: [segunda],
      });
      expect(lista.rows.map(({ movil_id }) => movil_id)).not.toContain(movilId);
    }));

  it("rechaza con cierre_incompleto, sin efectos, si falta un control de signos (CU-23)", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context, { control: false });
      await sync(context, [disponible(context)]);
      const antes = await estadoActual(context);

      const respuesta = await callSync(context, [cerrar(51, context)]);
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "cierre_incompleto" });
      expect(await estadoActual(context)).toEqual(antes);
    }));

  it("informa en DETAIL lo que falta", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context, { control: false });
      await sync(context, [disponible(context)]);
      const respuesta = await callSync(context, [cerrar(52, context)]);
      expect(respuesta.error).toMatchObject({ detail: "control_signos" });
    }));

  it("rechaza a la operadora y a una tripulación no asignada", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      await sync(context, [disponible(context)]);
      const antes = await estadoActual(context);

      const operadora = await callSync(
        context,
        [{ ...cerrar(53, context), usuarioId: fixtures.users.operadora }],
        fixtures.users.operadora,
      );
      expect(operadora.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });

      const ajena = await callSync(context, [
        { ...cerrar(54, context), agregadoId: context.unassignedAttention },
      ]);
      expect(ajena.error).toMatchObject({ code: "42501" });
      expect(await estadoActual(context)).toEqual(antes);
    }));

  it("rechaza el cierre antes de disponible y cuando ya está cerrada con estado_invalido", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      const antes = await callSync(context, [cerrar(55, context)]);
      expect(antes.error).toMatchObject({ code: "P0001", message: "estado_invalido" });

      await sync(context, [disponible(context)]);
      await sync(context, [cerrar(56, context)]);
      const otra = await callSync(context, [cerrar(57, context)]);
      expect(otra.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    }));

  it("rechaza el cierre antes de que la atención esté entregada", () =>
    transaction(async (context) => {
      const respuesta = await callSync(context, [cerrar(58, context)]);
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    }));

  it("responde duplicado al reenviar el mismo UUID, sin efectos nuevos", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      await sync(context, [disponible(context)]);
      await sync(context, [cerrar(59, context)]);
      const despues = await estadoActual(context);

      const segundo = await callSync(context, [cerrar(59, context)]);
      expect(segundo.rows[0]?.respuesta).toEqual({ resultados: [{ id: uuid(59), estado: "duplicado" }] });
      expect(await estadoActual(context)).toEqual(despues);
    }));

  it("deja completar el control de signos faltante con la atención entregada y luego cierra (CU-23)", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context, { control: false });
      await sync(context, [disponible(context)]);
      expect((await callSync(context, [cerrar(61, context)])).error).toMatchObject({
        message: "cierre_incompleto",
      });

      await sync(context, [evento(62, context, "control_signos", { glasgow: 15 })]);
      await sync(context, [cerrar(63, context)]);
      expect(await estadoActual(context)).toMatchObject({ atencion: "cerrada", solicitud: "cerrada" });
    }));

  it("sigue rechazando incidentes con la atención entregada y controles con la atención cerrada", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      await context.client.query(
        `INSERT INTO public.tipo_incidente (id, nombre, impide_continuar_def)
         VALUES (30253, 'Incidente sintético KIN-025', false)`,
      );
      const incidente = await callSync(context, [
        evento(64, context, "incidente", { tipoIncidenteId: 30253, impideContinuar: false, descripcion: "Vía cortada sintética" }),
      ]);
      expect(incidente.error).toMatchObject({ code: "P0001", message: "estado_invalido" });

      await sync(context, [disponible(context)]);
      await sync(context, [cerrar(65, context)]);
      const control = await callSync(context, [evento(66, context, "control_signos", { glasgow: 15 })]);
      expect(control.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    }));

  it("rechaza datos dentro del evento de cierre", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      await sync(context, [disponible(context)]);
      const respuesta = await callSync(context, [evento(60, context, "cerrar_atencion", { nota: "x" })]);
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
    }));

  it("rechaza el UPDATE directo a cerrada de la tripulación y de la operadora (D-106)", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      await sync(context, [disponible(context)]);
      const antes = await estadoActual(context);

      const tripulacion = await asUser(context.client, {
        user: fixtures.users.tripulacion,
        sql: "UPDATE public.atencion_traslado SET estado = 'cerrada', cerrada_en = now() WHERE id = $1",
        values: [context.attention],
      });
      // 00049 quita el privilegio de columna: la tripulación ni siquiera llega al trigger de cierre.
      expect(tripulacion.error).toMatchObject({ code: "42501" });

      const soloFecha = await asUser(context.client, {
        user: fixtures.users.tripulacion,
        sql: "UPDATE public.atencion_traslado SET cerrada_en = now() WHERE id = $1",
        values: [context.attention],
      });
      expect(soloFecha.error).toMatchObject({ code: "42501" });

      const operadora = await asUser(context.client, {
        user: fixtures.users.operadora,
        sql: "UPDATE public.solicitud_traslado SET estado = 'cerrada' WHERE id = $1",
        values: [requestId],
      });
      expect(operadora.error).toMatchObject({ message: "cierre_solo_por_sync" });
      expect(await estadoActual(context)).toEqual(antes);
    }));

  it("no deja reabrir una atención cerrada ni agregarle controles o incidentes por escritura directa", () =>
    transaction(async (context) => {
      await prepararHastaEnBase(context);
      await sync(context, [disponible(context)]);
      await sync(context, [cerrar(80, context)]);
      const antes = await estadoActual(context);

      const reabrir = await asUser(context.client, {
        user: fixtures.users.tripulacion,
        sql: "UPDATE public.atencion_traslado SET estado = 'en_curso' WHERE id = $1",
        values: [context.attention],
      });
      expect(reabrir.error).toMatchObject({ code: "42501" });

      const control = await asUser(context.client, {
        user: fixtures.users.tripulacion,
        sql: `INSERT INTO public.control_signos (atencion_id, medido_en, glasgow, registrado_por)
              VALUES ($1, $2, 15, $3)`,
        values: [context.attention, timestamp, fixtures.users.tripulacion],
      });
      expect(control.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
      expect(await estadoActual(context)).toEqual(antes);
    }));

  it("no libera el móvil si otra atención sigue ocupándolo (la semilla lo permite, D-68)", () =>
    transaction(async (context) => {
      const types = await context.client.query<{ id: number }>(
        "SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'",
      );
      const otraSolicitud = "00000000-0025-4000-8000-000000000320";
      await context.client.query(
        `INSERT INTO public.solicitud_traslado
         (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
          paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
         VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, $5, 'despachada', $2, $2)`,
        [otraSolicitud, timestamp, fixtures.users.operadora, fixtures.patientIds[1], types.rows[0].id],
      );
      await context.client.query(
        `INSERT INTO public.atencion_traslado (solicitud_id, movil_id, despachador_id, estado)
         VALUES ($1, $2, $3, 'despachada')`,
        [otraSolicitud, movilId, fixtures.users.operadora],
      );

      await prepararHastaEnBase(context);
      await sync(context, [disponible(context)]);
      expect((await estadoActual(context)).movil).toBe("despachado");
      expect(await tiposDeEvento(context, context.attention)).not.toContain("liberar_movil");
    }));

  it("en la ruta suspendida disponible cierra la atención, libera el móvil y deja la solicitud suspendida", () =>
    transaction(async (context) => {
      await sync(context, [hito(70, context, "salida")]);
      const suspension = await asUser(context.client, {
        user: fixtures.users.operadora,
        sql: "SELECT * FROM public.suspender_solicitud($1, $2::smallint, $3)",
        values: [requestId, 9005, "Cambio de móvil"],
      });
      expect(suspension.error).toBeUndefined();

      await sync(context, [hito(71, context, "regreso"), hito(72, context, "en_base")]);
      await sync(context, [hito(73, context, "disponible")]);

      const estado = await estadoActual(context);
      expect(estado).toMatchObject({ atencion: "cerrada", solicitud: "suspendida", movil: "disponible" });
      expect(estado.cerrada_en).toBeInstanceOf(Date);
      expect(estado.clave_final_id).toBeNull();

      const cierre = await context.client.query(
        "SELECT datos FROM public.evento WHERE agregado_id = $1 AND tipo = 'cerrar_atencion'",
        [context.attention],
      );
      expect(cierre.rows).toEqual([{ datos: { ruta: "suspension" } }]);
    }));
});

describe("resumen de cierre para la tripulación (KIN-025, CU-23)", () => {
  const resumen = (context: Context, user: string, atencion = context.attention) =>
    asUser(context.client, {
      user,
      sql: "SELECT public.atencion_resumen_cierre($1) AS resumen",
      values: [atencion],
    });

  it("lista solo códigos de lo que falta, sin filas de entrega ni de controles", () =>
    transaction(async (context) => {
      const inicial = await resumen(context, fixtures.users.tripulacion);
      expect(inicial.error).toBeUndefined();
      expect(inicial.rows[0]?.resumen).toEqual({
        estado: "despachada",
        faltantes: [
          "hito_salida", "hito_recepcion", "hito_transporte", "hito_llegada", "hito_entrega",
          "hito_regreso", "hito_en_base", "hito_disponible", "entrega", "control_signos",
        ],
      });

      await prepararHastaEnBase(context);
      await sync(context, [disponible(context)]);
      const completo = await resumen(context, fixtures.users.tripulacion);
      expect(completo.rows[0]?.resumen).toEqual({ estado: "entregada", faltantes: [] });
    }));

  it("rechaza a la operadora y a una tripulación no asignada", () =>
    transaction(async (context) => {
      const operadora = await resumen(context, fixtures.users.operadora);
      expect(operadora.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
      const ajena = await resumen(context, fixtures.users.tripulacion, context.unassignedAttention);
      expect(ajena.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
    }));

  it("responde atencion_no_encontrada para un id inexistente", () =>
    transaction(async (context) => {
      const respuesta = await resumen(context, fixtures.users.tripulacion, uuid(999));
      expect(respuesta.error).toMatchObject({ code: "P0002", message: "atencion_no_encontrada" });
    }));
});
