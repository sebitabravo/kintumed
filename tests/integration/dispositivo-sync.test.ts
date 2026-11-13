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

// Anexo A del Informe 2: `dispositivo` (UUID generado al instalar la PWA) y `evento.dispositivo_id`.
type DbError = { code: string; message: string };
type Context = { client: PoolClient; attention: string; unassignedAttention: string };

const timestamp = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0054-4000-8000-000000000300";
const driverId = "00000000-0054-4000-8000-000000000301";

const uuid = (indice: number): string =>
  `00000000-0054-4000-8000-${String(indice).padStart(12, "0")}`;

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
  await client.query("SAVEPOINT entrega_actor");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [input.user ?? ""]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT entrega_actor");
    return { rows: result.rows, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT entrega_actor");
    await client.query("RELEASE SAVEPOINT entrega_actor");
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
       VALUES ($1, 3, 'Conductor sintético KIN-054', 'Personal sintético', true, $2)`,
      [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente)
       VALUES (30542, 'B54', 'Base sintética KIN-054', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES (30541, 'K54-001', $1, 30542, 'disponible')`,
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
      values: [requestId, 30541, JSON.stringify(crew)],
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


const DISPOSITIVO = "00000000-0054-4000-8000-000000000800";

function salida(indice: number, context: Context, dispositivoId?: string) {
  return {
    id: uuid(indice),
    ...(dispositivoId ? { dispositivoId } : {}),
    usuarioId: fixtures.users.tripulacion,
    agregado: "atencion",
    agregadoId: context.attention,
    tipo: "hito_salida",
    ocurridoEn: timestamp,
    datos: { tipoHito: "salida" },
  };
}

const sincronizar = (context: Context, eventos: unknown, user: string = fixtures.users.tripulacion) =>
  asUser(context.client, {
    user,
    sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
    values: [JSON.stringify(eventos)],
  });

describe("dispositivo en el sync (Anexo A)", () => {
  it("registra el dispositivo y lo anota en el evento del hito", () =>
    transaction(async (context) => {
      const respuesta = await sincronizar(context, [salida(1, context, DISPOSITIVO)]);
      expect(respuesta.error).toBeUndefined();

      const dispositivo = await context.client.query(
        "SELECT usuario_id, ultimo_sync_en IS NOT NULL AS sincronizado FROM public.dispositivo WHERE id = $1",
        [DISPOSITIVO],
      );
      expect(dispositivo.rows).toEqual([{ usuario_id: fixtures.users.tripulacion, sincronizado: true }]);

      const eventos = await context.client.query(
        "SELECT tipo, dispositivo_id FROM public.evento WHERE agregado_id = $1 AND tipo = 'hito_salida' AND origen = 'pwa'",
        [context.attention],
      );
      expect(eventos.rows).toEqual([{ tipo: "hito_salida", dispositivo_id: DISPOSITIVO }]);
    }));

  it("sin dispositivo el sync funciona y el evento queda sin dispositivo", () =>
    transaction(async (context) => {
      expect((await sincronizar(context, [salida(2, context)])).error).toBeUndefined();
      const { rows } = await context.client.query("SELECT dispositivo_id FROM public.evento WHERE id = $1", [uuid(2)]);
      expect(rows).toEqual([{ dispositivo_id: null }]);
    }));

  it("repetir el envío no duplica el dispositivo", () =>
    transaction(async (context) => {
      await sincronizar(context, [salida(3, context, DISPOSITIVO)]);
      await sincronizar(context, [salida(3, context, DISPOSITIVO)]);
      const { rows } = await context.client.query("SELECT count(*)::int AS total FROM public.dispositivo WHERE id = $1", [
        DISPOSITIVO,
      ]);
      expect(rows[0].total).toBe(1);
    }));

  it("un dispositivo de otra cuenta se rechaza y no deja efectos", () =>
    transaction(async (context) => {
      await context.client.query("INSERT INTO public.dispositivo (id, usuario_id) VALUES ($1, $2)", [
        DISPOSITIVO,
        fixtures.users.operadora,
      ]);
      const respuesta = await sincronizar(context, [salida(4, context, DISPOSITIVO)]);
      expect(respuesta.error).toMatchObject({ code: "42501", message: "dispositivo_ajeno" });
      const { rows } = await context.client.query("SELECT count(*)::int AS total FROM public.evento WHERE id = $1", [uuid(4)]);
      expect(rows[0].total).toBe(0);
    }));
});
