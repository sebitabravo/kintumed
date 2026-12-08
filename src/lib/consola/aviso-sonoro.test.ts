import { describe, expect, it } from "vitest";
import { esLecturaObsoleta, formatearFrescura } from "./aviso-sonoro";

describe("aviso-sonoro y frescura de lectura", () => {
  it("marca lectura obsoleta a partir del umbral de 2 minutos", () => {
    const base = 1_700_000_000_000;
    expect(esLecturaObsoleta(null, base)).toBe(false);
    expect(esLecturaObsoleta(base, base + 60_000)).toBe(false);
    expect(esLecturaObsoleta(base, base + 120_000)).toBe(true);
  });

  it("formatea tiempo relativo legible en español formal", () => {
    const base = 1_700_000_000_000;
    expect(formatearFrescura(base, base + 25_000)).toBe("hace menos de 1 min");
    expect(formatearFrescura(base, base + 60_000)).toBe("hace 1 min");
    expect(formatearFrescura(base, base + 5 * 60_000)).toBe("hace 5 min");
    expect(formatearFrescura(base, base + 60 * 60_000)).toBe("hace 1 h");
    expect(formatearFrescura(base, base + 3 * 60 * 60_000)).toBe("hace 3 h");
  });
});
