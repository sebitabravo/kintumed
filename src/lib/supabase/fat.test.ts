import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cargarAtencionesAsignadas, cargarFat } from "./fat";

const ATENCION_ID = "00000000-0000-4000-8000-000000000201";
const SOLICITUD_ID = "00000000-0000-4000-8000-000000000101";
const FILAS: Record<string, Record<string, unknown>[]> = {
  atencion_traslado: [{
    id: ATENCION_ID, numero_fat: 4001, solicitud_id: SOLICITUD_ID, movil_id: 7, estado: "despachada",
  }],
  solicitud_traslado: [{
    id: SOLICITUD_ID, folio: 4001, paciente_id: "patient-id", servicio_origen_id: 13,
    destino_solicitado_id: 31, programada_para: "2026-10-26T13:00:00.000Z", estado: "despachada",
    motivo_suspension_id: null,
  }],
  solicitud_requerimiento: [{ solicitud_id: SOLICITUD_ID, requerimiento_id: 1 }],
  requerimiento: [{ id: 1, nombre: "Camilla" }],
  servicio: [{ id: 13, recinto_id: 21, nombre: "Servicio de origen" }],
  recinto: [{ id: 21, nombre: "Origen" }, { id: 31, nombre: "Destino" }],
  paciente: [{ id: "patient-id", codigo_sintetico: "PAC-0001" }],
  movil: [{ id: 7, tipo_movil_id: 8 }],
  tipo_movil: [{ id: 8, nombre: "Ambulancia básica" }],
  tipo_hito: [
    { id: 1, codigo: "despacho", orden: 1 },
    { id: 2, codigo: "salida", orden: 2 },
  ],
  hito_atencion: [{ id: "hito-1", atencion_id: ATENCION_ID, tipo_hito_id: 1, ocurrido_en: "2026-10-26T13:07:00.000Z" }],
  documento_tipo: [{ id: 1, nombre: "Documento sintético" }],
  documento_atencion: [{ atencion_id: ATENCION_ID, documento_tipo_id: 1 }],
  preparacion_tipo: [{ id: 2, codigo: "equipo", nombre: "Equipo", vigente: true }],
  preparacion_atencion: [{ atencion_id: ATENCION_ID, preparacion_tipo_id: 2 }],
};

function crearSupabase(tablas: typeof FILAS = FILAS, errorTabla?: string) {
  const from = (tabla: string) => {
    const filtros: Array<(fila: Record<string, unknown>) => boolean> = [];
    const builder: Record<string, (...args: never[]) => unknown> = {};
    builder.select = (() => builder) as never;
    builder.eq = ((campo: string, valor: unknown) => {
      filtros.push((fila) => fila[campo] === valor);
      return builder;
    }) as never;
    builder.in = ((campo: string, valores: readonly unknown[]) => {
      filtros.push((fila) => valores.includes(fila[campo]));
      return builder;
    }) as never;
    builder.order = (() => builder) as never;
    const resolver = () => ({
      data:
        errorTabla === tabla
          ? null
          : (tablas[tabla] ?? []).filter((fila) => filtros.every((filtro) => filtro(fila))),
      error: errorTabla === tabla ? { message: "error sintético" } : null,
    });
    builder.maybeSingle = (async () => {
      const resultado = resolver();
      return { data: resultado.data?.[0] ?? null, error: resultado.error };
    }) as never;
    builder.then = ((resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(resolver()).then(resolve, reject)) as never;
    return builder;
  };
  return { from } as unknown as SupabaseClient;
}

describe("adaptador de lectura FAT", () => {
  it("mapea solo los datos operativos y conserva tiempos de programación y de hito separados", async () => {
    const resultado = await cargarFat(crearSupabase(), ATENCION_ID);
    expect(resultado).toEqual({
      ok: true,
      fat: {
        id: ATENCION_ID,
        numero: 4001,
        solicitudFolio: 4001,
        estado: "despachada",
        solicitudEstado: "despachada",
        motivoSuspension: null,
        pacienteCodigo: "PAC-0001",
        origen: "Origen · Servicio de origen",
        destino: "Destino",
        programadaPara: "2026-10-26T13:00:00.000Z",
        tipoMovil: "Ambulancia básica",
        requerimientos: ["Camilla"],
        hitos: [
          {
            id: "despacho",
            codigo: "despacho",
            orden: 1,
            registrado: { id: "hito-1", ocurridoEn: "2026-10-26T13:07:00.000Z" },
          },
          { id: "salida", codigo: "salida", orden: 2, registrado: null },
        ],
        documentos: [{ id: 1, nombre: "Documento sintético", marcado: true }],
        preparaciones: [{ id: 2, codigo: "equipo", nombre: "Equipo", vigente: true, marcado: true }],
      },
    });
    const dto = JSON.stringify(resultado);
    expect(dto).not.toMatch(/nombre_visible|rut|edad|prevision|diagnostico|observacion|cargo|actor/i);
    expect(dto).toContain("PAC-0001");
  });

  it("solo devuelve atenciones visibles por RLS y marca una consulta fallida como error", async () => {
    await expect(cargarAtencionesAsignadas(crearSupabase())).resolves.toMatchObject({
      ok: true,
      atenciones: [{ id: ATENCION_ID, pacienteCodigo: "PAC-0001", programadaPara: "2026-10-26T13:00:00.000Z" }],
    });
    await expect(cargarAtencionesAsignadas(crearSupabase(FILAS, "atencion_traslado"))).resolves.toEqual({
      ok: false,
      motivo: "error",
    });
    await expect(cargarFat(crearSupabase({ ...FILAS, atencion_traslado: [] }), ATENCION_ID)).resolves.toEqual({
      ok: false,
      motivo: "no_encontrada",
    });
  });
});

describe("aviso de suspensión de la FAT", () => {
  it("expone estado y motivo por nombre, sin incluir la observación de la operadora", async () => {
    const tablas = {
      ...FILAS,
      solicitud_traslado: [{
        ...FILAS.solicitud_traslado[0], estado: "suspendida", motivo_suspension_id: 9005,
        observaciones: "Observación sintética privada",
      }],
      motivo_suspension: [{ id: 9005, nombre: "móvil" }],
    };
    const resultado = await cargarFat(crearSupabase(tablas), ATENCION_ID);
    expect(resultado).toMatchObject({ ok: true, fat: { solicitudEstado: "suspendida", motivoSuspension: "móvil" } });
    expect(JSON.stringify(resultado)).not.toContain("Observación sintética privada");
  });

  it("avisa un error si falla la lectura del motivo suspendido", async () => {
    const tablas = {
      ...FILAS,
      solicitud_traslado: [{ ...FILAS.solicitud_traslado[0], estado: "suspendida", motivo_suspension_id: 9005 }],
      motivo_suspension: [{ id: 9005, nombre: "móvil" }],
    };
    await expect(cargarFat(crearSupabase(tablas, "motivo_suspension"), ATENCION_ID))
      .resolves.toEqual({ ok: false, motivo: "error" });
  });
});
