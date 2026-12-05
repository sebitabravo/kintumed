import { describe, expect, it } from "vitest";
import { horaDispositivoAdmisible, TOLERANCIA_RELOJ_MS } from "./hora-dispositivo";

const AHORA = Date.parse("2026-12-04T12:00:00.000Z");
const iso = (ms: number): string => new Date(ms).toISOString();

describe("horaDispositivoAdmisible (cota superior de la hora del dispositivo)", () => {
  it("acepta horas pasadas, la hora actual y el desfase tolerado exacto", () => {
    expect(horaDispositivoAdmisible("2026-01-01T12:30:00.000Z", AHORA)).toBe(true);
    expect(horaDispositivoAdmisible(iso(AHORA), AHORA)).toBe(true);
    expect(horaDispositivoAdmisible(iso(AHORA + TOLERANCIA_RELOJ_MS), AHORA)).toBe(true);
  });

  it("rechaza horas más allá del desfase tolerado, incluido un año lejano", () => {
    expect(horaDispositivoAdmisible(iso(AHORA + TOLERANCIA_RELOJ_MS + 1), AHORA)).toBe(false);
    expect(horaDispositivoAdmisible("2099-01-01T00:00:00.000Z", AHORA)).toBe(false);
  });

  it("rechaza textos que no son una fecha", () => {
    expect(horaDispositivoAdmisible("infinity", AHORA)).toBe(false);
    expect(horaDispositivoAdmisible("", AHORA)).toBe(false);
  });
});
