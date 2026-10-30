import { describe, expect, it } from "vitest";
import { sesionVencida } from "./sesion";

describe("sesionVencida", () => {
  it("no vence si falta la expiración", () => {
    expect(sesionVencida(undefined, 100_000)).toBe(false);
  });
  it("vence después de la expiración", () => {
    expect(sesionVencida(100, 101_000)).toBe(true);
  });
  it("no vence antes de la expiración", () => {
    expect(sesionVencida(100, 99_999)).toBe(false);
  });
  it("vence en el límite exacto", () => {
    expect(sesionVencida(100, 100_000)).toBe(true);
  });
  it("no vence con NaN", () => {
    expect(sesionVencida(Number.NaN, 100_000)).toBe(false);
    expect(sesionVencida(100, Number.NaN)).toBe(false);
  });
});
