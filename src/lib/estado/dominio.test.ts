import { describe, expect, it } from "vitest";
import { disponibilidadDiaria, estadoGeneral, inicioHistorial, interrupciones, latenciaP95 } from "./dominio";
import type { Muestra } from "./dominio";

const ahora = Date.parse("2026-10-31T12:00:00Z");
const inicio = Date.parse("2026-10-02T00:00:00Z");
const minuto = 60_000;
const muestra = (componente: Muestra["componente"], ok: boolean, medidoEn: number, latenciaMs = 20): Muestra =>
  ({ componente, ok, medidoEn, latenciaMs });

describe("dominio de estado", () => {
  it("da 30 días UTC y distingue un día sin muestras de disponibilidad cero", () => {
    expect(inicioHistorial(ahora)).toBe(inicio);
    const dias = disponibilidadDiaria([], "base", ahora);
    expect(dias).toHaveLength(30);
    expect(dias[0]).toMatchObject({ inicio, porcentaje: null, estado: "sin_datos", total: 0 });
    expect(dias.at(-1)?.inicio).toBe(Date.parse("2026-10-31T00:00:00Z"));
    expect(estadoGeneral([])).toBe("sin_datos");
    expect(interrupciones([], ahora)).toEqual([]);
    expect(latenciaP95([], "base", ahora)).toBeNull();
  });

  it("un fallo aislado degrada el estado pero no confirma una interrupción", () => {
    const muestras = [muestra("base", false, ahora), muestra("auth", true, ahora)];
    expect(estadoGeneral(muestras)).toBe("degradado");
    expect(interrupciones(muestras, ahora)).toEqual([]);
    expect(disponibilidadDiaria(muestras, "base", ahora).at(-1)).toMatchObject({
      porcentaje: 0, estado: "degradado", total: 1,
    });
  });

  it("la recuperación separa fallos aislados y el último resultado manda", () => {
    const muestras = [
      muestra("base", true, ahora), muestra("base", false, ahora - minuto),
      muestra("base", true, ahora - 2 * minuto), muestra("base", false, ahora - 3 * minuto),
      muestra("auth", true, ahora),
    ];
    expect(interrupciones(muestras, ahora)).toEqual([]);
    expect(estadoGeneral(muestras)).toBe("operativo");
    expect(disponibilidadDiaria(muestras, "base", ahora).at(-1)).toMatchObject({ porcentaje: 50, total: 4 });
  });

  it("confirma dos fallos del mismo componente y cuenta desde el primero hasta la recuperación", () => {
    const primerFallo = ahora - 30 * minuto;
    const muestras = [muestra("base", false, primerFallo), muestra("base", false, primerFallo + minuto)];
    expect(estadoGeneral(muestras)).toBe("interrupcion");
    expect(interrupciones(muestras, ahora)).toEqual([
      { inicio: primerFallo, fin: null, duracionMs: 30 * minuto, componentes: ["base"] },
    ]);
    muestras.push(muestra("auth", true, ahora), muestra("base", true, ahora - minuto));
    expect(estadoGeneral(muestras)).toBe("operativo");
    expect(interrupciones(muestras, ahora)).toEqual([
      { inicio: primerFallo, fin: ahora - minuto, duracionMs: 29 * minuto, componentes: ["base"] },
    ]);
  });

  it("agrupa interrupciones solapadas y colorea un día con solo mediciones fallidas como interrumpido", () => {
    const muestras = [
      muestra("base", false, inicio), muestra("base", false, inicio + minuto),
      muestra("auth", false, inicio + minuto), muestra("auth", false, inicio + 2 * minuto),
      muestra("base", true, inicio + 86_400_000), muestra("auth", true, inicio + 86_400_000 + minuto),
    ];
    expect(disponibilidadDiaria(muestras, "base", ahora)[0]).toMatchObject({
      porcentaje: 0, estado: "interrupcion", total: 2,
    });
    expect(interrupciones(muestras, ahora)).toEqual([{
      inicio, fin: inicio + 86_400_000 + minuto, duracionMs: 86_400_000 + minuto, componentes: ["base", "auth"],
    }]);
  });

  it("no cuenta datos fuera del rango, y calcula p95 por rango más próximo sobre las últimas 24 h", () => {
    const ultimas24 = ahora - 86_400_000;
    const muestras = [
      ...Array.from({ length: 20 }, (_, i) => muestra("base", i !== 18, ultimas24 + i * minuto, i + 1)),
      muestra("base", false, inicio - 1, 500), muestra("base", false, inicio - 2, 500),
      muestra("base", false, ahora + 1, 500), muestra("base", false, ahora + 2, 500),
      muestra("base", true, ultimas24 - 1, 500), muestra("auth", true, ahora, 500),
    ];
    expect(disponibilidadDiaria(muestras, "base", ahora).reduce((n, dia) => n + dia.total, 0)).toBe(21);
    expect(interrupciones(muestras, ahora)).toEqual([]);
    expect(latenciaP95(muestras, "base", ahora)).toBe(19);
    expect(latenciaP95(muestras, "auth", ahora)).toBe(500);
  });
});
