import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cargarHistorialSolicitud } from "./historial";

const SOLICITUD = "550e8400-e29b-41d4-a716-446655440000";
const ATENCION = "550e8400-e29b-41d4-a716-446655440001";
const ACTOR = "550e8400-e29b-41d4-a716-446655440002";
const OTRO_ACTOR = "550e8400-e29b-41d4-a716-446655440003";

type Fila = Record<string, unknown>;
type Tablas = Record<string, Fila[]>;
type Llamada = { tabla: string; metodo: string; args: unknown[] };

const crearSupabaseFalso = (tablas: Tablas, errores: Record<string, string> = {}) => {
  const llamadas: Llamada[] = [];
  const from = (tabla: string) => {
    const filtros: Array<(fila: Fila) => boolean> = [];
    const ordenes: Array<{ campo: string; ascendente: boolean }> = [];
    const builder: Record<string, unknown> = {};
    const registrar = (metodo: string, ...args: unknown[]) => llamadas.push({ tabla, metodo, args });
    builder.select = (columnas: string) => {
      registrar("select", columnas);
      return builder;
    };
    builder.eq = (campo: string, valor: unknown) => {
      filtros.push((fila) => fila[campo] === valor);
      registrar("eq", campo, valor);
      return builder;
    };
    builder.in = (campo: string, valores: readonly unknown[]) => {
      filtros.push((fila) => valores.includes(fila[campo]));
      registrar("in", campo, valores);
      return builder;
    };
    builder.order = (campo: string, opciones?: { ascending?: boolean }) => {
      ordenes.push({ campo, ascendente: opciones?.ascending !== false });
      registrar("order", campo, opciones);
      return builder;
    };
    const resolver = () => {
      if (errores[tabla]) return { data: null, error: { message: errores[tabla] } };
      const data = [...(tablas[tabla] ?? [])].filter((fila) => filtros.every((filtro) => filtro(fila)));
      data.sort((a, b) => {
        for (const { campo, ascendente } of ordenes) {
          const comparacion = String(a[campo] ?? "").localeCompare(String(b[campo] ?? ""));
          if (comparacion !== 0) return ascendente ? comparacion : -comparacion;
        }
        return 0;
      });
      return { data, error: null };
    };
    builder.maybeSingle = async () => ({ ...resolver(), data: resolver().data?.[0] ?? null });
    builder.then = (resolverPromesa: (valor: unknown) => unknown, rechazar?: (error: unknown) => unknown) =>
      Promise.resolve(resolver()).then(resolverPromesa, rechazar);
    return builder;
  };
  return { supabase: { from } as unknown as SupabaseClient, llamadas };
};

const TABLAS: Tablas = {
  solicitud_traslado: [{
    id: SOLICITUD,
    folio: 6001,
    estado: "registrada",
    recibida_en: "2026-10-20T12:00:00.000Z",
    clave_id: 6,
    destino_solicitado_id: 30002,
  }],
  atencion_traslado: [{ id: ATENCION, solicitud_id: SOLICITUD }],
  evento: [
    {
      id: "00000000-0000-4000-8000-000000000002",
      agregado: "atencion",
      agregado_id: ATENCION,
      tipo: "hito_llegada",
      estado_anterior: null,
      estado_nuevo: null,
      datos: { intento_id: "dato-interno", observacion: "no mostrar" },
      actor_id: null,
      origen: "web",
      ocurrido_en: "2026-10-20T12:02:00.000Z",
      recibido_en: "2026-10-20T12:02:01.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000001",
      agregado: "solicitud_traslado",
      agregado_id: SOLICITUD,
      tipo: "registrar",
      estado_anterior: null,
      estado_nuevo: "registrada",
      datos: null,
      actor_id: ACTOR,
      origen: "web",
      ocurrido_en: "2026-10-20T12:00:00.000Z",
      recibido_en: "2026-10-20T12:00:01.000Z",
    },
  ],
  usuario: [
    { id: ACTOR, nombre_visible: "Operadora Sintética" },
    { id: OTRO_ACTOR, nombre_visible: "Despachador Sintético" },
  ],
  clave_traslado: [{ id: 6, descripcion: "Clave demo" }],
  recinto: [{ id: 30002, nombre: "Recinto demo" }],
  motivo_rechazo: [],
};

describe("cargarHistorialSolicitud", () => {
  it("carga eventos de solicitud y atención en orden y devuelve solo datos presentables", async () => {
    const falso = crearSupabaseFalso(TABLAS);
    const resultado = await cargarHistorialSolicitud(falso.supabase, SOLICITUD);

    expect(resultado).toMatchObject({
      ok: true,
      historial: {
        solicitud: { folio: 6001, clave: "Clave demo", destino: "Recinto demo" },
        estadoReconstruido: "registrada",
      },
    });
    if (!resultado.ok) throw new Error("se esperaba historial");
    expect(resultado.historial.entradas.map((entrada) => entrada.hito)).toEqual([
      "Registro de la solicitud",
      "Llegada al destino",
    ]);
    expect(resultado.historial.entradas.map((entrada) => entrada.actor)).toEqual([ACTOR, "—"]);
    expect(falso.llamadas.some((llamada) => llamada.tabla === "usuario")).toBe(false);
    expect(resultado.historial.entradas[0]?.recibidoEn).toBe("2026-10-20T12:00:01.000Z");
    expect(JSON.stringify(resultado.historial.entradas)).not.toContain("dato-interno");
    expect(falso.llamadas).toContainEqual({
      tabla: "atencion_traslado",
      metodo: "eq",
      args: ["solicitud_id", SOLICITUD],
    });
    expect(falso.llamadas).toContainEqual({
      tabla: "evento",
      metodo: "in",
      args: ["agregado_id", [SOLICITUD, ATENCION]],
    });
    expect(falso.llamadas.filter((llamada) => llamada.tabla === "evento" && llamada.metodo === "order")).toEqual([
      { tabla: "evento", metodo: "order", args: ["ocurrido_en", { ascending: true }] },
      { tabla: "evento", metodo: "order", args: ["recibido_en", { ascending: true }] },
      { tabla: "evento", metodo: "order", args: ["id", { ascending: true }] },
    ]);
  });

  it("devuelve no_encontrada cuando no existe la solicitud", async () => {
    const resultado = await cargarHistorialSolicitud(
      crearSupabaseFalso({}).supabase,
      SOLICITUD,
    );
    expect(resultado).toEqual({ ok: false, motivo: "no_encontrada" });
  });

  it("devuelve error si falla una consulta secundaria", async () => {
    const resultado = await cargarHistorialSolicitud(
      crearSupabaseFalso(TABLAS, { evento: "fallo sintético" }).supabase,
      SOLICITUD,
    );
    expect(resultado).toEqual({ ok: false, motivo: "error" });
  });

  it("resuelve el motivo de suspensión numérico contra la tabla motivo_suspension", async () => {
    const falso = crearSupabaseFalso({
      ...TABLAS,
      motivo_suspension: [{ id: 9002, nombre: "Motivo sintético alfa" }],
      evento: [
        ...TABLAS.evento!,
        {
          id: "00000000-0000-4000-8000-000000000003",
          agregado: "solicitud_traslado",
          agregado_id: SOLICITUD,
          tipo: "suspender",
          estado_anterior: "en_gestion_cama",
          estado_nuevo: "suspendida",
          datos: { motivo: "9002" },
          actor_id: ACTOR,
          origen: "web",
          ocurrido_en: "2026-10-20T12:05:00.000Z",
          recibido_en: "2026-10-20T12:05:01.000Z",
        },
      ],
    });
    const resultado = await cargarHistorialSolicitud(falso.supabase, SOLICITUD);
    if (!resultado.ok) throw new Error("se esperaba historial");
    const suspension = resultado.historial.entradas.find((item) => item.hito === "Suspensión de la solicitud");
    expect(suspension?.detalle).toBe("Motivo: Motivo sintético alfa");
  });

  it("falla la carga completa si la consulta devuelve una fila evento malformada", async () => {
    const tablasConEventoInvalido = {
      ...TABLAS,
      evento: [...TABLAS.evento, { ...TABLAS.evento[0], id: 42 }],
    };

    const resultado = await cargarHistorialSolicitud(
      crearSupabaseFalso(tablasConEventoInvalido).supabase,
      SOLICITUD,
    );

    expect(resultado).toEqual({ ok: false, motivo: "error" });
  });
});
