import { describe, expect, it } from "vitest";
import { crearRng, crearUuid, elegir, enteroEnRango, esUuidValido } from "./aleatorio";

const serie = (rng: () => number, cantidad: number): number[] =>
  Array.from({ length: cantidad }, () => rng());

describe("aleatorio determinista", () => {
  it("repite la secuencia con la misma semilla y la cambia con otra", () => {
    expect(serie(crearRng(20260302), 100)).toEqual(serie(crearRng(20260302), 100));
    expect(serie(crearRng(20260302), 100)).not.toEqual(serie(crearRng(7), 100));
  });

  it("devuelve valores en [0, 1)", () => {
    for (const valor of serie(crearRng(1), 1000)) {
      expect(valor).toBeGreaterThanOrEqual(0);
      expect(valor).toBeLessThan(1);
    }
  });

  it("enteroEnRango respeta los límites inclusivos", () => {
    const rng = crearRng(20260302);
    for (let i = 0; i < 1000; i += 1) {
      const valor = enteroEnRango(rng, 3, 7);
      expect(valor).toBeGreaterThanOrEqual(3);
      expect(valor).toBeLessThanOrEqual(7);
      expect(Number.isInteger(valor)).toBe(true);
    }
  });

  it("elegir toma valores de la lista y falla con lista vacía", () => {
    const rng = crearRng(20260302);
    expect(["a", "b", "c"]).toContain(elegir(rng, ["a", "b", "c"]));
    expect(() => elegir(rng, [])).toThrow(/al menos un valor/);
  });

  it("crearUuid devuelve UUID v4 únicos y bien formados", () => {
    const rng = crearRng(20260302);
    const uuids = serie(rng, 1000).map(() => crearUuid(rng));
    expect(new Set(uuids).size).toBe(1000);
    for (const uuid of uuids) expect(esUuidValido(uuid)).toBe(true);
  });
});
