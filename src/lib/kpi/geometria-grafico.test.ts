import { describe, expect, it } from "vitest";
import { calcularMarcasEscala } from "./geometria-grafico";

describe("calcularMarcasEscala", () => {
  it("devuelve [0] para máximos cero o no finitos", () => {
    expect(calcularMarcasEscala(0)).toEqual([0]);
    expect(calcularMarcasEscala(-5)).toEqual([0]);
    expect(calcularMarcasEscala(Number.NaN)).toEqual([0]);
  });

  it("enumera enteros consecutivos para máximos pequeños (1 a 4)", () => {
    expect(calcularMarcasEscala(1)).toEqual([0, 1]);
    expect(calcularMarcasEscala(3)).toEqual([0, 1, 2, 3]);
    expect(calcularMarcasEscala(4)).toEqual([0, 1, 2, 3, 4]);
  });

  it("genera marcas limpias y monotónicas para máximos medianos y grandes", () => {
    expect(calcularMarcasEscala(10)).toEqual([0, 5, 10]);
    expect(calcularMarcasEscala(20)).toEqual([0, 5, 10, 15, 20]);
    expect(calcularMarcasEscala(100)).toEqual([0, 25, 50, 75, 100]);
    expect(calcularMarcasEscala(23)).toEqual([0, 10, 20, 23]);
  });
});
