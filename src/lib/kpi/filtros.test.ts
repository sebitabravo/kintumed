import { describe, expect, it } from "vitest";
import {
  UMBRAL_CELDA_BAJA,
  calcularAtajosPeriodo,
  calcularPercentil,
  contarDiasHabiles,
  mesChileDeIso,
  puedeVerIndicadores,
  suprimirCeldaBaja,
  validarConsultaIndicadores,
} from "./filtros";

describe("kpi/filtros (KIN-026)", () => {
  it("autoriza únicamente al rol jefatura y excluye auditor (D-108)", () => {
    expect(puedeVerIndicadores("jefatura")).toBe(true);
    expect(puedeVerIndicadores("auditor")).toBe(false);
    expect(puedeVerIndicadores("operadora")).toBe(false);
    expect(puedeVerIndicadores("gestor_cama")).toBe(false);
    expect(puedeVerIndicadores("tripulacion")).toBe(false);
    expect(puedeVerIndicadores("admin")).toBe(false);
  });

  it("valida rango de fechas y claveId con Zod", () => {
    const ok = validarConsultaIndicadores({ desde: "2026-10-01", hasta: "2026-10-31", claveId: "4" });
    expect(ok).toEqual({
      ok: true,
      filtros: { desde: "2026-10-01", hasta: "2026-10-31", claveId: 4 },
    });

    const invertido = validarConsultaIndicadores({ desde: "2026-11-01", hasta: "2026-10-01" });
    expect(invertido.ok).toBe(false);
    if (!invertido.ok) {
      expect(invertido.errores.some((e) => e.campo === "hasta")).toBe(true);
    }

    const claveMala = validarConsultaIndicadores({ claveId: "abc" });
    expect(claveMala.ok).toBe(false);

    const fechaInvalida = validarConsultaIndicadores({ desde: "2026-02-30" });
    expect(fechaInvalida.ok).toBe(false);
  });

  it("suprime celdas bajas según RNF-12 cuando 0 < n < umbral", () => {
    expect(UMBRAL_CELDA_BAJA).toBe(5);
    expect(suprimirCeldaBaja(0, 12)).toEqual({ estado: "sin_datos", conteo: 0, valor: null });
    expect(suprimirCeldaBaja(4, 12)).toEqual({ estado: "suprimido_rnf12", conteo: null, valor: null });
    expect(suprimirCeldaBaja(5, 12)).toEqual({ estado: "visible", conteo: 5, valor: 12 });
  });

  it("calcula percentiles P50, P90 y p95 de forma determinista", () => {
    const valores = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(calcularPercentil(valores, 50)).toBe(55);
    expect(calcularPercentil(valores, 90)).toBe(91);
    expect(calcularPercentil(valores, 95)).toBeCloseTo(95.5, 6);
    expect(calcularPercentil([42], 90)).toBe(42);
    expect(calcularPercentil([], 90)).toBeNull();
  });

  it("cuenta días hábiles y agrupa meses en calendario America/Santiago", () => {
    // Viernes 2026-10-30 a lunes 2026-11-02 = 1 día hábil.
    expect(contarDiasHabiles("2026-10-30", "2026-11-02T14:00:00.000Z")).toBe(1);
    expect(contarDiasHabiles("2026-10-30", "2026-10-30T18:00:00.000Z")).toBe(0);
    // 2026-11-01T22:30 CLST es domingo en Chile (2026-11-02T01:30Z es lunes en UTC).
    expect(contarDiasHabiles("2026-10-30", "2026-11-02T01:30:00.000Z")).toBe(0);
    // 2026-11-02T22:30 CLST es lunes en Chile (2026-11-03T01:30Z es martes en UTC).
    expect(contarDiasHabiles("2026-10-30", "2026-11-03T01:30:00.000Z")).toBe(1);
    // 2026-10-31T22:30 CLST cae en octubre en Chile aunque sea 2026-11-01 en UTC.
    expect(mesChileDeIso("2026-11-01T01:30:00.000Z")).toBe("2026-10");
    // 2027-01-01 es feriado legal en Chile (viernes): exportar el lunes 4 cuenta solo 1 día hábil.
    expect(contarDiasHabiles("2026-12-31", "2027-01-04T15:00:00.000Z")).toBe(1);
    // Admite feriados móviles adicionales (ej. Semana Santa) por parámetro.
    expect(contarDiasHabiles("2026-10-30", "2026-11-03T15:00:00.000Z", new Set(["2026-11-02"]))).toBe(1);
  });

  it("calcula atajos de período incluyendo mes anterior en cruce de año", () => {
    const atajos = calcularAtajosPeriodo("2026-01-15");
    expect(atajos.map((a) => [a.id, a.desde, a.hasta])).toEqual([
      ["7d", "2026-01-09", "2026-01-15"],
      ["30d", "2025-12-17", "2026-01-15"],
      ["mes-actual", "2026-01-01", "2026-01-15"],
      ["mes-anterior", "2025-12-01", "2025-12-31"],
    ]);
  });
});
