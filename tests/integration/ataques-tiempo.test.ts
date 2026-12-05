import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, enTransaccion, type DbError } from "./_ataques";
import { aplicarMigraciones, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

// Pruebas adversariales (HITO-FUTURO, S-01, S-02, S-03): la hora que informa el dispositivo debe caer entre la
// recepción de la solicitud y la hora del servidor, con 5 minutos de tolerancia (00064). Postgres real.

type Context = { client: PoolClient; attention: string };

const recibida = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0064-4000-8000-000000000300";
const driverId = "00000000-0064-4000-8000-000000000301";
const movilId = 30641;

const uuid = (indice: number): string => `00000000-0064-4000-8000-${String(indice).padStart(12, "0")}`;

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

const asUser = (client: PoolClient, input: { user: string; sql: string; values: unknown[] }) =>
  comoUsuario(client, input.user, input.sql, input.values);

function transaction(action: (context: Context) => Promise<void>): Promise<void> {
  return enTransaccion(setupError, async (client) => {
    const types = await client.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'");
    await client.query(
      `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, activo, creado_en)
       VALUES ($1, 3, 'Conductor sintético 00064', 'Personal sintético', true, $2)`,
      [driverId, recibida],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente) VALUES (30642, 'B64', 'Base sintética 00064', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES ($1, 'K64-001', $2, 30642, 'disponible')`,
      [movilId, types.rows[0].id],
    );
    await client.query(
      `INSERT INTO public.solicitud_traslado
       (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
        paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
       VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, $5, 'programada', $2, $2)`,
      [requestId, recibida, fixtures.users.operadora, fixtures.patientIds[0], types.rows[0].id],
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
  });
}

function evento(indice: number, context: Context, tipo: string, ocurridoEn: string, datos: object = {}) {
  return {
    id: uuid(indice),
    usuarioId: fixtures.users.tripulacion,
    agregado: "atencion",
    agregadoId: context.attention,
    tipo,
    ocurridoEn,
    datos,
  };
}

const hito = (indice: number, context: Context, codigo: string, ocurridoEn = recibida) =>
  evento(indice, context, `hito_${codigo}`, ocurridoEn, { tipoHito: codigo });

function sync(context: Context, eventos: unknown[]) {
  return asUser(context.client, {
    user: fixtures.users.tripulacion,
    sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
    values: [JSON.stringify(eventos)],
  });
}

async function aceptado(context: Context, eventos: unknown[]): Promise<void> {
  const respuesta = await sync(context, eventos);
  expect(respuesta.error).toBeUndefined();
}

function fueraDeRango(respuesta: { error?: DbError }): void {
  expect(respuesta.error).toMatchObject({ code: "P0001", message: "hora_fuera_de_rango" });
}

async function horaServidor(client: PoolClient, desfase: string): Promise<string> {
  const { rows } = await client.query<{ hora: string }>(
    `SELECT to_char((now() + $1::interval) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS hora`,
    [desfase],
  );
  return rows[0].hora;
}

const HASTA_ENTREGA = ["salida", "recepcion", "transporte", "llegada", "entrega"] as const;
const ENTREGA = {
  recintoId: 9001,
  receptorNombre: "Ana Sintética",
  receptorCargo: "Enfermera sintética",
  conforme: true,
};

describe("ataque HITO-FUTURO / S-01: hito con hora futura congela la cadena", () => {
  it("rechaza un hito con hora 2099 y deja registrar el siguiente hito legítimo", () =>
    transaction(async (context) => {
      fueraDeRango(await sync(context, [hito(1, context, "salida", "2099-01-01T00:00:00.000Z")]));
      await aceptado(context, [hito(2, context, "salida")]);
      await aceptado(context, [hito(3, context, "recepcion")]);
    }));

  it("rechaza el mismo ataque por la vía de escritura directa que usa POST /api/atenciones/{id}/hitos", () =>
    transaction(async (context) => {
      const tipo = await context.client.query<{ id: number }>("SELECT id FROM public.tipo_hito WHERE codigo = 'salida'");
      const respuesta = await asUser(context.client, {
        user: fixtures.users.tripulacion,
        sql: `INSERT INTO public.hito_atencion (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por)
              VALUES ($1, $2, $3, $4, $5)`,
        values: [uuid(4), context.attention, tipo.rows[0].id, "2099-01-01T00:00:00Z", fixtures.users.tripulacion],
      });
      fueraDeRango(respuesta);
    }));

  it("tolera 5 minutos de desfase del reloj y rechaza más allá", () =>
    transaction(async (context) => {
      fueraDeRango(await sync(context, [hito(5, context, "salida", await horaServidor(context.client, "6 minutes"))]));
      await aceptado(context, [hito(6, context, "salida", await horaServidor(context.client, "4 minutes"))]);
    }));
});

describe("ataque S-01: hora anterior a la recepción de la solicitud", () => {
  it("rechaza un hito de 1970", () =>
    transaction(async (context) => {
      fueraDeRango(await sync(context, [hito(10, context, "salida", "1970-01-01T00:00:00.000Z")]));
    }));

  it("tolera 5 minutos antes de la recepción y rechaza más atrás", () =>
    transaction(async (context) => {
      fueraDeRango(await sync(context, [hito(11, context, "salida", "2026-01-01T12:24:00.000Z")]));
      await aceptado(context, [hito(12, context, "salida", "2026-01-01T12:26:00.000Z")]);
    }));
});

describe("ataque S-03: RPC directa con horas no finitas", () => {
  for (const hora of ["infinity", "-infinity"]) {
    it(`rechaza ocurridoEn = '${hora}' enviado directo a sincronizar_eventos`, () =>
      transaction(async (context) => {
        fueraDeRango(await sync(context, [hito(20, context, "salida", hora)]));
      }));
  }

  it("rechaza control de signos, incidente y entrega con hora 2099", () =>
    transaction(async (context) => {
      const futuro = "2099-01-01T00:00:00.000Z";
      const tipoIncidente = await context.client.query<{ id: number }>(
        "SELECT id FROM public.tipo_incidente ORDER BY id LIMIT 1",
      );
      fueraDeRango(await sync(context, [evento(21, context, "control_signos", futuro, { glasgow: 14, sat: 96 })]));
      fueraDeRango(await sync(context, [evento(22, context, "incidente", futuro, {
        tipoIncidenteId: tipoIncidente.rows[0].id, impideContinuar: false, descripcion: "Vía cortada sintética",
      })]));
      await aceptado(context, HASTA_ENTREGA.map((codigo, i) => hito(30 + i, context, codigo)));
      fueraDeRango(await sync(context, [evento(23, context, "entrega", futuro, ENTREGA)]));
    }));
});

describe("ataque S-02: cierre con hora arbitraria sesga cerrada_en y los KPI", () => {
  async function hastaDisponible(context: Context): Promise<void> {
    await aceptado(context, [evento(40, context, "control_signos", recibida, { glasgow: 14, sat: 96 })]);
    await aceptado(context, HASTA_ENTREGA.map((codigo, i) => hito(41 + i, context, codigo)));
    await aceptado(context, [evento(50, context, "entrega", recibida, ENTREGA)]);
    await aceptado(context, ["regreso", "en_base", "disponible"].map((codigo, i) => hito(51 + i, context, codigo)));
  }

  it("rechaza cerrar_atencion con hora 2099 o 1970 y acepta el cierre legítimo", () =>
    transaction(async (context) => {
      await hastaDisponible(context);
      fueraDeRango(await sync(context, [evento(60, context, "cerrar_atencion", "2099-01-01T00:00:00.000Z")]));
      fueraDeRango(await sync(context, [evento(61, context, "cerrar_atencion", "1970-01-01T00:00:00.000Z")]));
      await aceptado(context, [evento(62, context, "cerrar_atencion", recibida)]);
      const { rows } = await context.client.query(
        "SELECT estado, cerrada_en FROM public.atencion_traslado WHERE id = $1",
        [context.attention],
      );
      expect(rows[0]).toEqual({ estado: "cerrada", cerrada_en: new Date(recibida) });
    }));
});
