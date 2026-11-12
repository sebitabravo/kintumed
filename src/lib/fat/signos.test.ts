import { describe, expect, it } from "vitest";
import { esquemaControlSignos } from "./signos";

describe("esquemaControlSignos (KIN-019, CU-18)", () => {
  it("acepta un control con valores dentro de rango", () => {
    const resultado = esquemaControlSignos.safeParse({ glasgow: 15, sat: 100, fc: 80 });
    expect(resultado.success).toBe(true);
  });

  it("rechaza Glasgow 18 con mensaje de rango (CP-07)", () => {
    const resultado = esquemaControlSignos.safeParse({ glasgow: 18 });
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.message).toContain("3 y 15");
  });

  it("rechaza SAT 120 con mensaje de rango (CP-07)", () => {
    const resultado = esquemaControlSignos.safeParse({ sat: 120 });
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.message).toContain("50 y 100");
  });

  it("acepta los límites exactos de Glasgow, SAT y FC", () => {
    expect(esquemaControlSignos.safeParse({ glasgow: 3 }).success).toBe(true);
    expect(esquemaControlSignos.safeParse({ glasgow: 15 }).success).toBe(true);
    expect(esquemaControlSignos.safeParse({ sat: 50 }).success).toBe(true);
    expect(esquemaControlSignos.safeParse({ sat: 100 }).success).toBe(true);
    expect(esquemaControlSignos.safeParse({ fc: 20 }).success).toBe(true);
    expect(esquemaControlSignos.safeParse({ fc: 250 }).success).toBe(true);
  });

  it("rechaza FC fuera de 20–250", () => {
    expect(esquemaControlSignos.safeParse({ fc: 19 }).success).toBe(false);
    expect(esquemaControlSignos.safeParse({ fc: 251 }).success).toBe(false);
  });

  it("rechaza decimales en enteros y temperatura fuera de 0–99,9", () => {
    expect(esquemaControlSignos.safeParse({ fc: 80.5 }).success).toBe(false);
    expect(esquemaControlSignos.safeParse({ temperatura: 99.9 }).success).toBe(true);
    expect(esquemaControlSignos.safeParse({ temperatura: 100 }).success).toBe(false);
  });

  it("rechaza claves desconocidas y alias snake_case", () => {
    expect(esquemaControlSignos.safeParse({ glasgow: 10, texto_libre: "x" }).success).toBe(false);
    expect(esquemaControlSignos.safeParse({ pa_sistolica: 120 }).success).toBe(false);
  });

  it("acepta paSistolica y paDiastolica en camelCase", () => {
    const resultado = esquemaControlSignos.safeParse({ paSistolica: 120, paDiastolica: 80 });
    expect(resultado.success).toBe(true);
  });
});
