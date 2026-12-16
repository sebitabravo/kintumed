import { afterEach, describe, expect, it, vi } from "vitest";
import { vibrarConfirmacion } from "./vibracion";

afterEach(() => vi.unstubAllGlobals());

const conMovimientoReducido = (matches: boolean) => vi.stubGlobal("matchMedia", vi.fn(() => ({ matches })));

describe("vibrarConfirmacion", () => {
  it("emite un pulso corto cuando el dispositivo puede vibrar", () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    conMovimientoReducido(false);

    vibrarConfirmacion();

    expect(vibrate).toHaveBeenCalledExactlyOnceWith(35);
  });

  it("no vibra si la persona pide menos movimiento", () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    conMovimientoReducido(true);

    vibrarConfirmacion();

    expect(vibrate).not.toHaveBeenCalled();
  });

  it("no falla donde la API no existe", () => {
    vi.stubGlobal("navigator", {});
    expect(() => vibrarConfirmacion()).not.toThrow();
  });
});
