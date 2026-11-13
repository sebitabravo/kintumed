import { describe, expect, it } from "vitest";
import { esperaReintentoMs } from "./cola";

// CU-22, flujo alternativo 2a del Informe 2: «espera exponencial (5 s, 15 s, 45 s… hasta 5 min)».
describe("espera de reintento de la cola (CU-22 2a)", () => {
  it.each([
    [1, 5_000],
    [2, 15_000],
    [3, 45_000],
    [4, 135_000],
    [5, 300_000],
    [12, 300_000],
  ])("en el intento %i espera %i ms", (intentos, esperado) => {
    expect(esperaReintentoMs(intentos)).toBe(esperado);
  });

  it("nunca pasa de 5 minutos", () => {
    expect(esperaReintentoMs(1_000)).toBe(300_000);
  });
});
