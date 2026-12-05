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
type Context = { client: PoolClient; attention: string };

const timestamp = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0071-4000-8000-000000000200";
const driverId = "00000000-0071-4000-8000-000000000201";
const movilId = 30197;
const tipoIncidenteId = 30198;
// RF-37 y Tabla 56 (Informe 2): el incidente lleva descripción sintética, sin RUN ni nombres.
const descripcion = "Vía cortada sintética";

const uuid = (indice: number): string =>
  `00000000-0071-4000-8000-${String(indice).padStart(12, "0")}`;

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
  await client.query("SAVEPOINT suspension_actor");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [input.user ?? ""]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT suspension_actor");
    return { rows: result.rows, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT suspension_actor");
    await client.query("RELEASE SAVEPOINT suspension_actor");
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
       VALUES ($1, 3, 'Conductor sintético KIN-071 suspensión', 'Personal sintético', true, $2)`,
      [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente)
       VALUES (30196, 'B71', 'Base sintética KIN-071 suspensión', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES ($1, 'K71-001', $2, 30196, 'disponible')`,
      [movilId, types.rows[0].id],
    );
    await client.query(
      `INSERT INTO public.tipo_incidente (id, nombre, impide_continuar_def)
       VALUES ($1, 'Incidente sintético KIN-071', false)`,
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
      values: [requestId, movilId, JSON.stringify(crew)],
    });
    expect(dispatched.error).toBeUndefined();

    await action({ client, attention: dispatched.rows[0].id as string });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

function evento(indice: number, context: Context, datos: Record<string, unknown>) {
  return {
    id: uuid(indice),
    usuarioId: fixtures.users.tripulacion,
    agregado: "atencion",
    agregadoId: context.attention,
    tipo: "incidente",
    ocurridoEn: timestamp,
    datos,
  };
}

function sincronizar(context: Context, eventos: unknown) {
  return asUser(context.client, {
    user: fixtures.users.tripulacion,
    sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
    values: [JSON.stringify(eventos)],
  });
}

async function eventosDeSuspension(client: PoolClient) {
  const { rows } = await client.query(
    `SELECT agregado, agregado_id, actor_id, origen, datos
     FROM public.evento WHERE tipo = 'suspension_solicitada' ORDER BY recibido_en`,
  );
  return rows;
}

async function estadoDeSolicitud(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ estado: string }>(
    "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
    [requestId],
  );
  return rows[0].estado;
}

describe("suspensión solicitada por un incidente que impide continuar (CU-19, flujo alterno)", () => {
  it("deja un evento suspension_solicitada en el traslado con el actor de la tripulación", () =>
    transaction(async (context) => {
      const respuesta = await sincronizar(context, [
        evento(1, context, { tipoIncidenteId, impideContinuar: true, descripcion }),
      ]);
      expect(respuesta.error).toBeUndefined();
      expect(await eventosDeSuspension(context.client)).toEqual([
        {
          agregado: "solicitud_traslado",
          agregado_id: requestId,
          actor_id: fixtures.users.tripulacion,
          origen: "pwa",
          datos: { incidenteId: uuid(1), tipoIncidenteId },
        },
      ]);
    }));

  it("no crea evento de suspensión cuando el incidente no impide continuar", () =>
    transaction(async (context) => {
      const respuesta = await sincronizar(context, [
        evento(2, context, { tipoIncidenteId, impideContinuar: false, descripcion }),
      ]);
      expect(respuesta.error).toBeUndefined();
      expect(await eventosDeSuspension(context.client)).toEqual([]);
    }));

  it("no duplica el evento cuando el mismo incidente vuelve por sync", () =>
    transaction(async (context) => {
      const incidente = evento(3, context, { tipoIncidenteId, impideContinuar: true, descripcion });
      await sincronizar(context, [incidente]);
      const reenvio = await sincronizar(context, [incidente]);
      expect(reenvio.rows[0]?.respuesta).toEqual({ resultados: [{ id: uuid(3), estado: "duplicado" }] });
      expect(await eventosDeSuspension(context.client)).toHaveLength(1);
    }));

  it("no duplica el evento cuando el mismo incidente se inserta otra vez por la vía directa", () =>
    transaction(async (context) => {
      const insertar = () =>
        asUser(context.client, {
          user: fixtures.users.tripulacion,
          sql: `INSERT INTO public.incidente
                 (id, atencion_id, tipo_incidente_id, ocurrido_en, descripcion, impide_continuar)
               VALUES ($1, $2, $3, $4, $5, true)`,
          values: [uuid(4), context.attention, tipoIncidenteId, timestamp, descripcion],
        });
      expect((await insertar()).error).toBeUndefined();
      expect((await insertar()).error).toBeDefined();
      expect(await eventosDeSuspension(context.client)).toHaveLength(1);
    }));

  it("no cambia el estado de la solicitud: la suspensión la decide la operadora", () =>
    transaction(async (context) => {
      await sincronizar(context, [
        evento(5, context, { tipoIncidenteId, impideContinuar: true, descripcion }),
      ]);
      expect(await estadoDeSolicitud(context.client)).toBe("despachada");
    }));

  it("la operadora ve la suspensión pendiente del traslado en ruta", () =>
    transaction(async (context) => {
      await sincronizar(context, [
        evento(6, context, { tipoIncidenteId, impideContinuar: true, descripcion }),
      ]);
      const operadora = await asUser(context.client, {
        user: fixtures.users.operadora,
        sql: `SELECT agregado_id FROM public.evento
               WHERE agregado = 'solicitud_traslado' AND tipo = 'suspension_solicitada'
                 AND agregado_id = ANY($1::uuid[])`,
        values: [[requestId]],
      });
      expect(operadora.error).toBeUndefined();
      expect(operadora.rows).toEqual([{ agregado_id: requestId }]);
    }));

  it("la operadora suspende por CU-09 con motivo y la solicitud queda suspendida", () =>
    transaction(async (context) => {
      await sincronizar(context, [
        evento(7, context, { tipoIncidenteId, impideContinuar: true, descripcion }),
      ]);
      const { rows: motivos } = await context.client.query<{ id: number }>(
        "SELECT id FROM public.motivo_suspension ORDER BY id LIMIT 1",
      );
      const suspension = await asUser(context.client, {
        user: fixtures.users.operadora,
        sql: "SELECT * FROM public.suspender_solicitud($1, $2::smallint, $3)",
        values: [requestId, motivos[0].id, "Incidente en ruta"],
      });
      expect(suspension.error).toBeUndefined();
      expect(await estadoDeSolicitud(context.client)).toBe("suspendida");
    }));

  it("la consulta de pendientes de la operadora solo devuelve traslados en ruta", () =>
    transaction(async (context) => {
      await sincronizar(context, [
        evento(9, context, { tipoIncidenteId, impideContinuar: true, descripcion }),
      ]);
      const eventos = await asUser(context.client, {
        user: fixtures.users.operadora,
        sql: `SELECT agregado_id FROM public.evento
               WHERE agregado = 'solicitud_traslado' AND tipo = 'suspension_solicitada'`,
        values: [],
      });
      expect(eventos.error).toBeUndefined();
      const pendientes = await asUser(context.client, {
        user: fixtures.users.operadora,
        sql: `SELECT id, folio FROM public.solicitud_traslado
               WHERE id = ANY($1::uuid[]) AND estado = ANY($2::text[])
               ORDER BY folio`,
        values: [eventos.rows.map((fila) => fila.agregado_id), ["despachada", "en_curso"]],
      });
      expect(pendientes.error).toBeUndefined();
      expect(pendientes.rows.map((fila) => fila.id)).toEqual([requestId]);
    }));

  it("gestor_cama no lee el evento de suspensión ni el incidente (Tabla 20)", () =>
    transaction(async (context) => {
      await sincronizar(context, [
        evento(8, context, { tipoIncidenteId, impideContinuar: true, descripcion }),
      ]);
      const eventos = await asUser(context.client, {
        user: fixtures.users.gestor_cama,
        sql: "SELECT id FROM public.evento WHERE tipo = 'suspension_solicitada'",
        values: [],
      });
      expect(eventos.error).toBeUndefined();
      expect(eventos.rows).toEqual([]);

      const incidentes = await asUser(context.client, {
        user: fixtures.users.gestor_cama,
        sql: "SELECT id FROM public.incidente WHERE atencion_id = $1",
        values: [context.attention],
      });
      expect(incidentes.error).toBeUndefined();
      expect(incidentes.rows).toEqual([]);
    }));
});
