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
const requestId = "00000000-0020-4000-8000-000000000300";
const driverId = "00000000-0020-4000-8000-000000000301";

const uuid = (indice: number): string =>
  `00000000-0020-4000-8000-${String(indice).padStart(12, "0")}`;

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
       VALUES ($1, 3, 'Conductor sintético KIN-020', 'Personal sintético', true, $2)`,
      [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente)
       VALUES (30202, 'B21', 'Base sintética KIN-020', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES (30201, 'K20-001', $1, 30202, 'disponible')`,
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
      values: [requestId, 30201, JSON.stringify(crew)],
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

// Lleva la atención a `entregada` con los hitos reales en orden, para probar la entrega después.
const HITOS_HASTA_ENTREGA = ["salida", "recepcion", "transporte", "llegada", "entrega"] as const;

function hito(indice: number, codigo: string, context: Context) {
  return {
    id: uuid(indice),
    usuarioId: fixtures.users.tripulacion,
    agregado: "atencion",
    agregadoId: context.attention,
    tipo: `hito_${codigo}`,
    ocurridoEn: timestamp,
    datos: { tipoHito: codigo },
  };
}

function entrega(indice: number, context: Context, datos: Record<string, unknown>, cambios = {}) {
  return {
    id: uuid(indice),
    usuarioId: fixtures.users.tripulacion,
    agregado: "atencion",
    agregadoId: context.attention,
    tipo: "entrega",
    ocurridoEn: timestamp,
    datos,
    ...cambios,
  };
}

const DATOS_VALIDOS = {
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

async function llegarAEntregada(context: Context): Promise<void> {
  const lote = HITOS_HASTA_ENTREGA.map((codigo, indice) => hito(indice + 1, codigo, context));
  const respuesta = await callSync(context, lote);
  expect(respuesta.error).toBeUndefined();
}

async function contarEntregas(context: Context): Promise<number> {
  const { rows } = await context.client.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM public.entrega_paciente WHERE atencion_id = $1",
    [context.attention],
  );
  return rows[0].total;
}

describe("sincronización de entrega y receptor (KIN-020, CU-20, D-14)", () => {
  it("registra la entrega tras el hito y genera el evento con el UUID del dispositivo", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      const respuesta = await callSync(context, [entrega(10, context, DATOS_VALIDOS)]);
      expect(respuesta.error).toBeUndefined();
      expect(respuesta.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(10), estado: "aceptado" }],
      });

      const { rows } = await context.client.query(
        `SELECT receptor_nombre, receptor_cargo, conforme FROM public.entrega_paciente
         WHERE atencion_id = $1`,
        [context.attention],
      );
      expect(rows).toEqual([
        { receptor_nombre: "Ana Sintética", receptor_cargo: "Enfermera sintética", conforme: true },
      ]);

      const evento = await context.client.query(
        "SELECT tipo FROM public.evento WHERE id = $1",
        [uuid(10)],
      );
      expect(evento.rows[0]).toEqual({ tipo: "entrega" });
    }));

  it("responde duplicado al reenviar la misma entrega sin filas nuevas", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      const lote = [entrega(11, context, DATOS_VALIDOS)];
      await callSync(context, lote);
      const segundo = await callSync(context, lote);
      expect(segundo.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(11), estado: "duplicado" }],
      });
      expect(await contarEntregas(context)).toBe(1);
    }));

  it("responde en_revision si el mismo UUID llega con otra carga", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      await callSync(context, [entrega(12, context, DATOS_VALIDOS)]);
      const divergente = await callSync(context, [
        entrega(12, context, { ...DATOS_VALIDOS, conforme: false, observacion: "Receptor no firma conformidad" }),
      ]);
      expect(divergente.rows[0]?.respuesta).toEqual({
        resultados: [{ id: uuid(12), estado: "en_revision" }],
      });
      expect(await contarEntregas(context)).toBe(1);
    }));

  it("registra «no conforme» con su observación (CU-20 3a)", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      const respuesta = await callSync(context, [
        entrega(40, context, { ...DATOS_VALIDOS, conforme: false, observacion: "  Receptor no firma conformidad  " }),
      ]);
      expect(respuesta.error).toBeUndefined();
      const { rows } = await context.client.query(
        "SELECT conforme, observacion FROM public.entrega_paciente WHERE atencion_id = $1",
        [context.attention],
      );
      expect(rows).toEqual([{ conforme: false, observacion: "Receptor no firma conformidad" }]);
    }));

  it("rechaza «no conforme» sin observación y observaciones con RUN o nombre de persona", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      for (const [indice, datos] of [
        [41, { ...DATOS_VALIDOS, conforme: false }],
        [42, { ...DATOS_VALIDOS, conforme: false, observacion: "   " }],
        [43, { ...DATOS_VALIDOS, conforme: false, observacion: "Habló con 12.345.678-5" }],
        [44, { ...DATOS_VALIDOS, conforme: false, observacion: "Lo recibió Juan Perez" }],
        [45, { ...DATOS_VALIDOS, conforme: true, observacion: "a".repeat(201) }],
      ] as const) {
        const respuesta = await callSync(context, [entrega(indice, context, datos)]);
        expect(respuesta.error, `caso ${indice}`).toMatchObject({ code: "P0001", message: "dato_invalido" });
      }
      expect(await contarEntregas(context)).toBe(0);
    }));

  it("rechaza la entrega antes del hito entrega con estado_invalido y no deja fila", () =>
    transaction(async (context) => {
      const lote = HITOS_HASTA_ENTREGA.slice(0, 4).map((codigo, indice) => hito(indice + 1, codigo, context));
      await callSync(context, lote);
      const respuesta = await callSync(context, [entrega(13, context, DATOS_VALIDOS)]);
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
      expect(await contarEntregas(context)).toBe(0);
    }));

  it("rechaza una segunda entrega con otro UUID con entrega_duplicada (una por atención)", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      await callSync(context, [entrega(14, context, DATOS_VALIDOS)]);
      const segunda = await callSync(context, [entrega(15, context, DATOS_VALIDOS)]);
      expect(segunda.error).toMatchObject({ code: "P0001", message: "entrega_duplicada" });
      expect(await contarEntregas(context)).toBe(1);
    }));

  it("rechaza un recinto que no existe en el catálogo (404 en la traducción)", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      const respuesta = await callSync(context, [
        entrega(16, context, { ...DATOS_VALIDOS, recintoId: 32000 }),
      ]);
      expect(respuesta.error).toMatchObject({ code: "P0002", message: "recinto_no_encontrado" });
      expect(await contarEntregas(context)).toBe(0);
    }));

  it("rechaza un recinto inactivo con catalogo_inactivo", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      await context.client.query("UPDATE public.recinto SET vigente = false WHERE id = $1", [9001]);
      const respuesta = await callSync(context, [entrega(17, context, DATOS_VALIDOS)]);
      expect(respuesta.error).toMatchObject({ code: "P0001", message: "catalogo_inactivo" });
      expect(await contarEntregas(context)).toBe(0);
    }));

  it("rechaza un RUT en el nombre y un nombre de persona en el cargo (filtro PII en la base)", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      const rut = await callSync(context, [
        entrega(18, context, { ...DATOS_VALIDOS, receptorNombre: "Ana 12.345.678-5" }),
      ]);
      expect(rut.error).toMatchObject({ code: "P0001", message: "dato_invalido" });

      const nombreEnCargo = await callSync(context, [
        entrega(19, context, { ...DATOS_VALIDOS, receptorCargo: "Juan Perez" }),
      ]);
      expect(nombreEnCargo.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
      expect(await contarEntregas(context)).toBe(0);
    }));

  it("rechaza claves desconocidas y tipos incorrectos con dato_invalido", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      const extra = await callSync(context, [
        entrega(20, context, { ...DATOS_VALIDOS, notas: "x" }),
      ]);
      expect(extra.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
      const conformeTexto = await callSync(context, [
        entrega(21, context, { ...DATOS_VALIDOS, conforme: "si" }),
      ]);
      expect(conformeTexto.error).toMatchObject({ code: "P0001", message: "dato_invalido" });
    }));

  it("rechaza a una cuenta que no es tripulacion", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      const respuesta = await callSync(
        context,
        [entrega(22, context, DATOS_VALIDOS, { usuarioId: fixtures.users.operadora })],
        fixtures.users.operadora,
      );
      expect(respuesta.error).toMatchObject({ code: "42501", message: "rol_no_autorizado" });
    }));

  it("rechaza a un tripulante no asignado a la atención", () =>
    transaction(async (context) => {
      await llegarAEntregada(context);
      const respuesta = await callSync(context, [
        entrega(23, context, DATOS_VALIDOS, { agregadoId: context.unassignedAttention }),
      ]);
      expect(respuesta.error).toMatchObject({ code: "42501" });
      expect(await contarEntregas(context)).toBe(0);
    }));
});
