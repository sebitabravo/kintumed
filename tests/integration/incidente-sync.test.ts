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

type DbError = { code: string; message: string };
type Context = { client: PoolClient; attention: string; unassignedAttention: string };

const timestamp = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0019-4000-8000-000000000200";
const driverId = "00000000-0019-4000-8000-000000000201";
const tipoIncidenteId = 30193;
// RF-37 y Tabla 56 (Informe 2): el incidente lleva descripción sintética, sin RUN ni nombres.
const descripcion = "Vía cortada sintética";

const uuid = (indice: number): string =>
  `00000000-0019-4000-8000-${String(indice).padStart(12, "0")}`;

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
  await client.query("SAVEPOINT incidente_actor");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [input.user ?? ""]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT incidente_actor");
    return { rows: result.rows, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT incidente_actor");
    await client.query("RELEASE SAVEPOINT incidente_actor");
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
       VALUES ($1, 3, 'Conductor sintético KIN-019 incidente', 'Personal sintético', true, $2)`,
      [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente)
       VALUES (30194, 'B20', 'Base sintética KIN-019 incidente', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES (30195, 'K19-002', $1, 30194, 'disponible')`,
      [types.rows[0].id],
    );
    await client.query(
      `INSERT INTO public.tipo_incidente (id, nombre, impide_continuar_def)
       VALUES ($1, 'Incidente sintético KIN-019', false)`,
      [tipoIncidenteId],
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
      values: [requestId, 30195, JSON.stringify(crew)],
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

async function contarIncidentes(context: Context): Promise<{ filas: number; descripcion: string | null }> {
  const { rows } = await context.client.query(
    `SELECT count(*)::int AS filas, max(descripcion) AS descripcion
     FROM public.incidente WHERE atencion_id = $1`,
    [context.attention],
  );
  return { filas: rows[0].filas, descripcion: rows[0].descripcion };
}

function evento(
  indice: number,
  context: Context,
  datos: Record<string, unknown>,
  cambios: Record<string, unknown> = {},
) {
  return {
    id: uuid(indice),
    usuarioId: fixtures.users.tripulacion,
    agregado: "atencion",
    agregadoId: context.attention,
    tipo: "incidente",
    ocurridoEn: timestamp,
    datos,
    ...cambios,
  };
}

function callSync(context: Context, eventos: unknown) {
  return asUser(context.client, {
    user: fixtures.users.tripulacion,
    sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
    values: [JSON.stringify(eventos)],
  });
}

describe("sincronización de incidente en ruta (KIN-019, CU-19)", () => {
  it("registra el incidente con su descripción, su evento y el UUID del dispositivo", () =>
    transaction(async (context) => {
      const respuesta = await callSync(context, [
        evento(1, context, { tipoIncidenteId, impideContinuar: true, descripcion }),
      ]);
      expect(respuesta.error).toBeUndefined();
      expect(respuesta.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(1), estado: "aceptado" }],
      });
      expect(await contarIncidentes(context)).toEqual({ filas: 1, descripcion });

      const { rows } = await context.client.query(
        "SELECT id, tipo FROM public.evento WHERE id = $1",
        [uuid(1)],
      );
      expect(rows[0]).toMatchObject({ id: uuid(1), tipo: "incidente" });
    }));

  it("responde duplicado al reenviar el mismo incidente sin filas nuevas", () =>
    transaction(async (context) => {
      const lote = [evento(2, context, { tipoIncidenteId, impideContinuar: false, descripcion })];
      await callSync(context, lote);
      const segundo = await callSync(context, lote);
      expect(segundo.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(2), estado: "duplicado" }],
      });
      expect(await contarIncidentes(context)).toEqual({ filas: 1, descripcion });
    }));

  it("rechaza una descripción con RUN, sin descripción y claves desconocidas, sin dejar fila", () =>
    transaction(async (context) => {
      for (const [indice, datos] of [
        [3, { tipoIncidenteId, impideContinuar: true, descripcion: "Paciente 12.345.678-5 con fiebre" }],
        [30, { tipoIncidenteId, impideContinuar: true }],
        [31, { tipoIncidenteId, impideContinuar: true, descripcion: "   " }],
        [32, { tipoIncidenteId, impideContinuar: true, descripcion, notas: "texto libre" }],
      ] as const) {
        const respuesta = await callSync(context, [evento(indice, context, datos)]);
        expect(respuesta.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
      }
      expect(await contarIncidentes(context)).toEqual({ filas: 0, descripcion: null });
    }));

  it("rechaza un tipo de incidente que no existe en el catálogo", () =>
    transaction(async (context) => {
      const respuesta = await callSync(context, [
        evento(4, context, { tipoIncidenteId: 32000, impideContinuar: false, descripcion }),
      ]);
      expect(respuesta.error).toMatchObject({ code: "P0002", message: "tipo_incidente_no_encontrado" });
      expect(await contarIncidentes(context)).toEqual({ filas: 0, descripcion: null });
    }));

  it("rechaza impideContinuar que no es booleano", () =>
    transaction(async (context) => {
      const respuesta = await callSync(context, [
        evento(5, context, { tipoIncidenteId, impideContinuar: "si", descripcion }),
      ]);
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
      expect(await contarIncidentes(context)).toEqual({ filas: 0, descripcion: null });
    }));

  it("rechaza a un tripulante no asignado a la atención", () =>
    transaction(async (context) => {
      const respuesta = await asUser(context.client, {
        user: fixtures.users.tripulacion,
        sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
        values: [
          JSON.stringify([
            evento(6, context, { tipoIncidenteId, impideContinuar: false, descripcion }, {
              agregadoId: context.unassignedAttention,
            }),
          ]),
        ],
      });
      expect(respuesta.error).toMatchObject({ code: "42501" });
      expect(await contarIncidentes(context)).toEqual({ filas: 0, descripcion: null });
    }));
});
