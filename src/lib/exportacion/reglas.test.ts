import { describe, expect, it } from "vitest";
import {
  agregarConteosPorMes,
  evaluarPlazoEntrega,
  diasHabilesDesdeCierrePeriodo,
  resumirPorMes,
  serializarCsv,
  validarRangoExportacion,
} from "./agregar.js";
import { MAX_MESES_EXPORTACION, nombreHojaMes } from "./especificacion.js";

const FILA = {
  recibidaEn: "2026-11-03T15:00:00.000Z",
  claveId: 6,
  recintoNombre: "DOMICILIO TEMUCO",
  tipoMovilNombre: "BASICO",
  baseCodigo: "13",
};

describe("nombreHojaMes", () => {
  it("respeta el límite de 31 caracteres y los caracteres válidos de Excel", () => {
    for (let mes = 1; mes <= 12; mes += 1) {
      const nombre = nombreHojaMes(2026, mes);
      expect(nombre.length).toBeLessThanOrEqual(31);
      expect(nombre).not.toMatch(/[[\]:*?/\\]/);
    }
  });
});

describe("agregarConteosPorMes (zona Chile)", () => {
  it("asigna al mes de Chile una solicitud cercana a la medianoche UTC", () => {
    const hojas = agregarConteosPorMes(
      [{ ...FILA, recibidaEn: "2026-12-01T02:30:00.000Z" }],
      "2026-11-01",
      "2026-12-31",
    );
    expect(hojas.map((h) => h.filas.length)).toEqual([1, 0]);
  });
});

describe("serializarCsv (descarga)", () => {
  it("antepone BOM UTF-8 para que Excel lea las tildes", () => {
    const csv = serializarCsv(agregarConteosPorMes([FILA], "2026-11-01", "2026-11-30"));
    expect(csv.startsWith("﻿MES,FECHA,")).toBe(true);
  });

  it("neutraliza celdas que Excel interpretaría como fórmula", () => {
    const hojas = agregarConteosPorMes(
      ["=HYPERLINK(1)", "@SUM(1)", "+1", "-1"].map((recintoNombre) => ({ ...FILA, recintoNombre })),
      "2026-11-01",
      "2026-11-30",
    );
    const lineas = serializarCsv(hojas).split("\n");
    for (const valor of ["'=HYPERLINK(1)", "'@SUM(1)", "'+1", "'-1"]) {
      expect(lineas.some((linea) => linea.includes(`,${valor},`))).toBe(true);
    }
  });

  it("escapa comillas y comas", () => {
    const csv = serializarCsv(
      agregarConteosPorMes([{ ...FILA, recintoNombre: 'H. "X", Temuco' }], "2026-11-01", "2026-11-30"),
    );
    expect(csv).toContain('"H. ""X"", Temuco"');
  });
});

describe("validarRangoExportacion (calendario y tope)", () => {
  it.each(["2026-13-45", "2026-02-30", "2026-00-10", "2026-11-31", "abcd-ef-gh"])(
    "rechaza la fecha imposible %s",
    (fecha) => {
      expect(validarRangoExportacion(fecha, "2026-12-31")).toEqual({
        ok: false,
        campos: [{ campo: "desde", mensaje: "fecha_invalida" }],
      });
      expect(validarRangoExportacion("2026-01-01", fecha)).toEqual({
        ok: false,
        campos: [{ campo: "hasta", mensaje: "fecha_invalida" }],
      });
    },
  );

  it("acepta el 29 de febrero solo en año bisiesto", () => {
    expect(validarRangoExportacion("2024-02-29", "2024-02-29").ok).toBe(true);
    expect(validarRangoExportacion("2026-02-29", "2026-02-29").ok).toBe(false);
  });

  it("limita el rango a la cantidad máxima de meses", () => {
    expect(MAX_MESES_EXPORTACION).toBe(24);
    expect(validarRangoExportacion("2025-01-01", "2026-12-31").ok).toBe(true);
    expect(validarRangoExportacion("2025-01-01", "2027-01-01")).toEqual({
      ok: false,
      campos: [{ campo: "hasta", mensaje: "rango_demasiado_largo" }],
    });
    expect(validarRangoExportacion("0001-01-01", "9999-12-31").ok).toBe(false);
  });
});

describe("plazo de entrega (SLA-03, KPI-P6)", () => {
  it("no cuenta fines de semana", () => {
    expect(diasHabilesDesdeCierrePeriodo("2026-11-30", new Date("2026-12-06T15:00:00.000Z"))).toBe(4);
  });

  it("cumple con un día hábil o menos desde el cierre", () => {
    expect(evaluarPlazoEntrega("2026-11-30", new Date("2026-12-01T15:00:00.000Z"))).toEqual({
      diasHabiles: 1,
      cumple: true,
    });
    expect(evaluarPlazoEntrega("2026-11-30", new Date("2026-11-30T15:00:00.000Z"))).toEqual({
      diasHabiles: 0,
      cumple: true,
    });
  });

  it("no cumple con dos días hábiles o más", () => {
    expect(evaluarPlazoEntrega("2026-11-30", new Date("2026-12-02T15:00:00.000Z"))).toEqual({
      diasHabiles: 2,
      cumple: false,
    });
  });

  it("cierre un viernes y entrega el lunes cumple", () => {
    expect(evaluarPlazoEntrega("2026-11-27", new Date("2026-11-30T15:00:00.000Z"))).toEqual({
      diasHabiles: 1,
      cumple: true,
    });
  });
});

describe("resumirPorMes", () => {
  it("totaliza solicitudes por mes y por clave, con claves ordenadas y ceros en meses vacíos", () => {
    const hojas = agregarConteosPorMes(
      [
        { ...FILA, claveId: 6 },
        { ...FILA, claveId: 6, recibidaEn: "2026-11-04T15:00:00.000Z" },
        { ...FILA, claveId: 4, recintoNombre: "H. PLC", recibidaEn: "2026-11-05T15:00:00.000Z" },
        { ...FILA, claveId: 6, recibidaEn: "2026-12-02T15:00:00.000Z" },
      ],
      "2026-10-01",
      "2026-12-31",
    );
    expect(resumirPorMes(hojas)).toEqual({
      claves: [4, 6],
      meses: [
        { mes: "OCTUBRE 2026", total: 0, porClave: { 4: 0, 6: 0 } },
        { mes: "NOVIEMBRE 2026", total: 3, porClave: { 4: 1, 6: 2 } },
        { mes: "DICIEMBRE 2026", total: 1, porClave: { 4: 0, 6: 1 } },
      ],
    });
  });

  it("devuelve solo los meses cuando no hay solicitudes", () => {
    expect(resumirPorMes(agregarConteosPorMes([], "2026-11-01", "2026-11-30"))).toEqual({
      claves: [],
      meses: [{ mes: "NOVIEMBRE 2026", total: 0, porClave: {} }],
    });
  });
});
