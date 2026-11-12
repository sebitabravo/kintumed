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
const requestId = "00000000-0019-4000-8000-000000000100";
const driverId = "00000000-0019-4000-8000-000000000101";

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
  input: { user: string | null; role?: "authenticated" | "anon"; sql: string; values: unknown[] },
) {
  await client.query("SAVEPOINT control_actor");
  try {
    await client.query(`SET LOCAL ROLE ${input.role ?? "authenticated"}`);
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [input.user ?? ""]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT control_actor");
    return { rows: result.rows, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT control_actor");
    await client.query("RELEASE SAVEPOINT control_actor");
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
       VALUES ($1, 3, 'Conductor sintético KIN-019', 'Personal sintético', true, $2)`,
      [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente)
       VALUES (30192, 'B19', 'Base sintética KIN-019', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES (30191, 'K19-001', $1, 30192, 'disponible')`,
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
      values: [requestId, 30191, JSON.stringify(crew)],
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

async function contarControles(context: Context): Promise<{ filas: number; glasgow: number | null }> {
  const { rows } = await context.client.query(
    `SELECT count(*)::int AS filas, max(glasgow)::int AS glasgow
     FROM public.control_signos WHERE atencion_id = $1`,
    [context.attention],
  );
  return { filas: rows[0].filas, glasgow: rows[0].glasgow };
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
    tipo: "control_signos",
    ocurridoEn: timestamp,
    datos,
    ...cambios,
  };
}

function callSync(
  context: Context,
  eventos: unknown,
  user: string | null = fixtures.users.tripulacion,
) {
  return asUser(context.client, {
    user,
    sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
    values: [JSON.stringify(eventos)],
  });
}

describe("sincronización de control_signos (KIN-019, CU-18, CP-07)", () => {
  it("acepta un control en rango, crea la fila y un evento con el UUID del dispositivo", () =>
    transaction(async (context) => {
      const respuesta = await callSync(context, [evento(1, context, { glasgow: 14, sat: 96 })]);
      expect(respuesta.error).toBeUndefined();
      expect(respuesta.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(1), estado: "aceptado" }],
      });
      expect(await contarControles(context)).toEqual({ filas: 1, glasgow: 14 });

      const { rows } = await context.client.query(
        "SELECT id, tipo, datos FROM public.evento WHERE id = $1",
        [uuid(1)],
      );
      expect(rows[0]).toMatchObject({ id: uuid(1), tipo: "control_signos" });
    }));

  it("responde duplicado al reenviar el mismo control sin filas nuevas (replay, respuesta perdida)", () =>
    transaction(async (context) => {
      const lote = [evento(2, context, { glasgow: 14 })];
      await callSync(context, lote);
      const segundo = await callSync(context, lote);
      expect(segundo.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(2), estado: "duplicado" }],
      });
      expect(await contarControles(context)).toEqual({ filas: 1, glasgow: 14 });
    }));

  it("responde en_revision si el mismo UUID llega con otra carga y no cambia la fila original", () =>
    transaction(async (context) => {
      await callSync(context, [evento(3, context, { glasgow: 14 })]);
      const divergente = await callSync(context, [evento(3, context, { glasgow: 9 })]);
      expect(divergente.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(3), estado: "en_revision" }],
      });
      expect(await contarControles(context)).toEqual({ filas: 1, glasgow: 14 });
    }));

  it("rechaza Glasgow 18 en la base aunque el cliente lo envíe (piso SQL, dato_invalido)", () =>
    transaction(async (context) => {
      const respuesta = await callSync(context, [evento(4, context, { glasgow: 18 })]);
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
      expect(await contarControles(context)).toEqual({ filas: 0, glasgow: null });
    }));

  it("es todo o nada: un lote con un control inválido no deja filas del resto", () =>
    transaction(async (context) => {
      const respuesta = await callSync(context, [
        evento(5, context, { glasgow: 12 }),
        evento(6, context, { sat: 120 }),
      ]);
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
      expect(await contarControles(context)).toEqual({ filas: 0, glasgow: null });
    }));

  it("rechaza a un usuario que no es el tripulante asignado a la atención", () =>
    transaction(async (context) => {
      const respuesta = await callSync(
        context,
        [evento(7, context, { glasgow: 14 }, { agregadoId: context.unassignedAttention })],
        fixtures.users.tripulacion,
      );
      expect(respuesta.error).toMatchObject({ code: "42501" });
      expect(await contarControles(context)).toEqual({ filas: 0, glasgow: null });
    }));

  it("rechaza el envío de un rol que no es tripulacion", () =>
    transaction(async (context) => {
      const respuesta = await callSync(
        context,
        [evento(8, context, { glasgow: 14 }, { usuarioId: fixtures.users.operadora })],
        fixtures.users.operadora,
      );
      expect(respuesta.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
    }));
});
