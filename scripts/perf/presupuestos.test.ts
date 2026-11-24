import { describe, expect, it } from "vitest";
import { evaluateBudgets } from "./presupuestos.mjs";

function report(performance = 0.85, lcp = 2500) {
  return {
    categories: {
      performance: { score: performance },
      accessibility: { score: 0.95 },
      "best-practices": { score: 0.90 },
    },
    audits: {
      "largest-contentful-paint": { numericValue: lcp },
      "cumulative-layout-shift": { numericValue: 0.1 },
      "total-blocking-time": { numericValue: 300 },
    },
  };
}

const passing = [
  { metric: "performance", value: 0.85, limit: 0.85, operator: ">=", pass: true },
  { metric: "accessibility", value: 0.95, limit: 0.95, operator: ">=", pass: true },
  { metric: "best-practices", value: 0.90, limit: 0.90, operator: ">=", pass: true },
  { metric: "LCP", value: 2500, limit: 2500, operator: "<=", pass: true },
  { metric: "CLS", value: 0.1, limit: 0.1, operator: "<=", pass: true },
  { metric: "TBT", value: 300, limit: 300, operator: "<=", pass: true },
];

function failing(index: number, value: number | null) {
  return passing.map((row, i) => i === index ? { ...row, value, pass: false } : row);
}

describe("presupuestos de Lighthouse", () => {
  it("aprueba los seis valores justo en el umbral", () => {
    expect(evaluateBudgets(report())).toEqual({ pass: true, rows: passing });
  });

  it("falla por rendimiento incluso si el valor redondeado parecería cumplir", () => {
    expect(evaluateBudgets(report(0.8499))).toEqual({ pass: false, rows: failing(0, 0.8499) });
  });

  it("falla por LCP superior a 2500 ms aunque las otras métricas cumplan", () => {
    expect(evaluateBudgets(report(0.85, 2501))).toEqual({ pass: false, rows: failing(3, 2501) });
  });

  it.each([{}, null])("rechaza un reporte vacío o inválido: %j", (input) => {
    const rows = passing.map((row) => ({ ...row, value: null, pass: false }));
    expect(evaluateBudgets(input)).toEqual({ pass: false, rows });
  });

  it.each([null, NaN, Infinity, -1, "100"])("rechaza un LCP inválido: %s", (numericValue) => {
    const input = report();
    const audits = { ...input.audits, "largest-contentful-paint": { numericValue } };
    expect(evaluateBudgets({ ...input, audits })).toEqual({ pass: false, rows: failing(3, null) });
  });

  it("rechaza un score fuera de escala", () => {
    expect(evaluateBudgets(report(1.01))).toEqual({ pass: false, rows: failing(0, null) });
  });
});
