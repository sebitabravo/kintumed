import { afterEach, describe, expect, it, vi } from "vitest";
import { emitirToast, EVENTO_TOAST } from "./toast";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("emitirToast", () => {
  it("despacha el CustomEvent kintumed:toast con mensaje y tono en navegador", () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    emitirToast("Hito guardado.", "exito");
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    const evento = dispatchEvent.mock.calls[0]?.[0] as CustomEvent;
    expect(evento.type).toBe(EVENTO_TOAST);
    expect(evento.detail).toEqual({ mensaje: "Hito guardado.", tono: "exito" });
  });

  it("ignora mensajes vacíos sin fallar en SSR", () => {
    expect(() => emitirToast("   ")).not.toThrow();
  });
});
