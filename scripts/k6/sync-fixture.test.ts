import { describe, expect, it } from "vitest";
import { validarFixtureSync } from "./sync-fixture.mjs";
import { loteSyncCompleto, rechazoSyncControlado, renderSyncSummary } from "./sync-contrato.mjs";

const ID = "00000000-0000-4000-8000-000000000001";
const USUARIO = "00000000-0000-4000-8000-000000000002";
const ATENCION = "00000000-0000-4000-8000-000000000003";
const ORDEN_HITOS_TEST = {
  despacho: 1,
  salida: 2,
  recepcion: 3,
  transporte: 4,
  llegada: 5,
  entrega: 6,
  regreso: 7,
  en_base: 8,
  disponible: 9,
};
const HITO = {
  id: ID,
  usuarioId: USUARIO,
  agregado: "atencion",
  agregadoId: ATENCION,
  tipo: "hito_llegada",
  ocurridoEn: "2026-12-06T12:00:00.000Z",
  datos: { tipoHito: "llegada" },
};

describe("fixture sintético de estrés para /api/sync", () => {
  it("acepta un lote reproducible de hitos sintéticos sin texto libre", () => {
    expect(validarFixtureSync({ eventos: [HITO] }, ORDEN_HITOS_TEST))
      .toEqual({ eventos: [HITO], usuarioId: USUARIO });
  });

  it("rechaza hitos de una misma atención fuera del orden de tipo_hito", () => {
    const salida = {
      ...HITO,
      id: "00000000-0000-4000-8000-000000000004",
      tipo: "hito_salida",
      ocurridoEn: "2026-12-06T12:01:00.000Z",
      datos: { tipoHito: "salida" },
    };

    expect(() => validarFixtureSync({ eventos: [HITO, salida] }, ORDEN_HITOS_TEST))
      .toThrow("hitos de una misma atención deben seguir el orden de tipo_hito");
  });

  it("usa el orden de hitos recibido del catálogo en vez de fijarlo en el runner", () => {
    const salida = {
      ...HITO,
      id: "00000000-0000-4000-8000-000000000004",
      tipo: "hito_salida",
      ocurridoEn: "2026-12-06T12:01:00.000Z",
      datos: { tipoHito: "salida" },
    };

    expect(validarFixtureSync({ eventos: [HITO, salida] }, { llegada: 1, salida: 2 }))
      .toMatchObject({ usuarioId: USUARIO });
  });

  it("exige el orden de tipo_hito para cada código de la fixture", () => {
    expect(() => validarFixtureSync({ eventos: [HITO] }, {}))
      .toThrow("orden del catálogo tipo_hito inválido");
  });

  it("rechaza tipos de evento con datos de identidad o texto libre", () => {
    expect(() => validarFixtureSync({
      eventos: [{ ...HITO, tipo: "entrega", datos: { receptorNombre: "Persona real" } }],
    }, ORDEN_HITOS_TEST)).toThrow("hito fuera del catálogo o con texto libre");
    expect(() => validarFixtureSync({
      eventos: [{ ...HITO, datos: { tipoHito: "llegada", observacion: "dato ajeno" } }],
    }, ORDEN_HITOS_TEST)).toThrow("hito fuera del catálogo o con texto libre");
  });

  it("rechaza lotes vacíos, sobre el límite y con cuentas mezcladas", () => {
    expect(() => validarFixtureSync({ eventos: [] }, ORDEN_HITOS_TEST)).toThrow("entre 1 y 50 eventos");
    expect(() => validarFixtureSync({ eventos: Array.from({ length: 51 }, (_, index) => ({
      ...HITO,
      id: `10000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    })) }, ORDEN_HITOS_TEST)).toThrow("entre 1 y 50 eventos");
    expect(() => validarFixtureSync({ eventos: [HITO, {
      ...HITO,
      id: "00000000-0000-4000-8000-000000000006",
      usuarioId: "00000000-0000-4000-8000-000000000004",
    }] }, ORDEN_HITOS_TEST))
      .toThrow("una sola cuenta");
  });

  it("rechaza UUID, hito, fecha y campos extra inválidos", () => {
    expect(() => validarFixtureSync({ eventos: [{ ...HITO, id: "PAC-0001" }] }, ORDEN_HITOS_TEST))
      .toThrow("fixture inválido");
    expect(() => validarFixtureSync({ eventos: [{ ...HITO, tipo: "control_signos" }] }, ORDEN_HITOS_TEST))
      .toThrow("hito fuera del catálogo o con texto libre");
    expect(() => validarFixtureSync({ eventos: [{ ...HITO, ocurridoEn: "ayer" }] }, ORDEN_HITOS_TEST))
      .toThrow("fixture inválido");
    expect(() => validarFixtureSync({ eventos: [{ ...HITO, nombre: "dato adicional" }] }, ORDEN_HITOS_TEST))
      .toThrow("fixture inválido");
  });
});

describe("respuestas de /api/sync bajo carga", () => {
  it("solo considera completo el lote cuando todos los eventos se aceptan o ya existían", () => {
    const otroId = "00000000-0000-4000-8000-000000000005";
    expect(loteSyncCompleto({ resultados: [
      { id: ID, estado: "aceptado" },
      { id: otroId, estado: "duplicado" },
    ] }, [ID, otroId])).toBe(true);
    expect(loteSyncCompleto({ resultados: [
      { id: ID, estado: "aceptado" },
      { id: otroId, estado: "en_revision" },
    ] }, [ID, otroId])).toBe(false);
  });

  it("detecta resultados faltantes, duplicados y ajenos", () => {
    expect(loteSyncCompleto({ resultados: [] }, [ID])).toBe(false);
    expect(loteSyncCompleto({ resultados: [
      { id: ID, estado: "aceptado" },
      { id: ID, estado: "duplicado" },
    ] }, [ID, "00000000-0000-4000-8000-000000000005"])).toBe(false);
    expect(loteSyncCompleto({ resultados: [{ id: "00000000-0000-4000-8000-000000000005", estado: "aceptado" }] }, [ID]))
      .toBe(false);
  });

  it("solo clasifica 429/503 con cuerpo JSON de error reconocible", () => {
    expect(rechazoSyncControlado(429, { error: "limite_temporal" })).toBe(true);
    expect(rechazoSyncControlado(503, { error: "servicio_no_disponible" })).toBe(true);
    expect(rechazoSyncControlado(503, "Service unavailable")).toBe(false);
    expect(rechazoSyncControlado(500, { error: "error_interno" })).toBe(false);
  });

  it("resume el resultado sin imprimir cookie ni contenido del fixture", () => {
    const resumen = renderSyncSummary({
      date: "2026-12-06T12:00:00.000Z",
      env: "local",
      commit: "abcdef0",
      events: 3,
      metrics: {},
    });

    expect(resumen).toContain("rampa acotada de 1 a 150 VUs");
    expect(resumen).toContain("`en_revision` invalida el lote");
    expect(resumen).toContain("Lote recuperado al terminar");
    expect(resumen).not.toContain("Cookie");
    expect(resumen).not.toContain("PAC-");
  });

  it("incluye el origen ya validado en el resumen de producción", () => {
    const resumen = renderSyncSummary({
      date: "2026-12-06T12:00:00.000Z",
      env: "produccion",
      origin: "https://kintumed.vercel.app",
      commit: "abcdef0",
      events: 1,
      metrics: {},
    });

    expect(resumen).toContain("Origen medido: `https://kintumed.vercel.app`");
  });
});
