import { describe, expect, it } from "vitest";
import { formatearFechaImpresion } from "./impresion";

describe("formatearFechaImpresion", () => {
  it("muestra día, mes, año, hora y minuto en la zona indicada", () => {
    // 18:30 UTC equivale a 15:30 en Chile continental en diciembre (UTC-3).
    const texto = formatearFechaImpresion(new Date("2026-12-05T18:30:00.000Z"), "America/Santiago");

    expect(texto).toContain("05-12-2026");
    expect(texto).toContain("15:30");
  });

  it("usa dos dígitos para el día y el mes, sin abreviar el año", () => {
    const texto = formatearFechaImpresion(new Date("2026-01-09T12:05:00.000Z"), "America/Santiago");

    expect(texto).toContain("09-01-2026");
    expect(texto).not.toMatch(/\b26\b/);
  });
});
