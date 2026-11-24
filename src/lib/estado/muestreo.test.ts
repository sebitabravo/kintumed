import { describe, expect, it, vi } from "vitest";
import { muestrearSiCorresponde } from "./muestreo";

const ahora = Date.parse("2026-10-31T12:00:00Z");
const medir = () => vi.fn().mockResolvedValue({ ok: false, latenciaMs: 74 });
const almacenar = () => vi.fn().mockResolvedValue(undefined);

describe("muestreo de estado", () => {
  it("en la primera visita guarda exactamente un resultado por componente, incluidos los fallos", async () => {
    const medirSonda = medir();
    const guardar = almacenar();
    await muestrearSiCorresponde({ ahora, recientes: async () => [], medirSonda, guardar });
    expect(medirSonda.mock.calls).toEqual([["base"], ["auth"]]);
    expect(guardar.mock.calls).toEqual([
      ["base", { ok: false, latenciaMs: 74 }], ["auth", { ok: false, latenciaMs: 74 }],
    ]);
  });

  it("omite solo el componente medido hace menos de 60 s y consulta desde el límite exacto", async () => {
    const recientes = vi.fn().mockResolvedValue(["base"]);
    const medirSonda = medir();
    const guardar = almacenar();
    await muestrearSiCorresponde({ ahora, recientes, medirSonda, guardar });
    expect(recientes).toHaveBeenCalledExactlyOnceWith(ahora - 60_000, ahora);
    expect(medirSonda).toHaveBeenCalledExactlyOnceWith("auth");
    expect(guardar).toHaveBeenCalledExactlyOnceWith("auth", { ok: false, latenciaMs: 74 });
  });

  it("no vuelve a sondear en recargas si ambas muestras son recientes", async () => {
    const medirSonda = medir();
    const guardar = almacenar();
    await muestrearSiCorresponde({ ahora, recientes: async () => ["base", "auth"], medirSonda, guardar });
    expect(medirSonda).not.toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();
  });

  it("no sondea si no puede comprobar el límite de frecuencia", async () => {
    const medirSonda = medir();
    const guardar = almacenar();
    const error = new Error("no hay acceso al historial");
    const recientes = vi.fn().mockRejectedValue(error);
    await expect(muestrearSiCorresponde({ ahora, recientes, medirSonda, guardar })).rejects.toBe(error);
    expect(medirSonda).not.toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();
  });
});
