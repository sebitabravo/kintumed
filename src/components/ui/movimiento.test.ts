import { beforeEach, describe, expect, it, vi } from "vitest";

const motion = vi.hoisted(() => ({
  animate: vi.fn((...argumentos: unknown[]) => {
    void argumentos;
    return { stop: vi.fn() };
  }),
  stagger: vi.fn((...argumentos: unknown[]) => {
    void argumentos;
    return vi.fn();
  }),
}));

vi.mock("motion", () => motion);

import { entrarElementos, reducirMovimiento } from "./movimiento";

describe("movimiento", () => {
  beforeEach(() => {
    motion.animate.mockClear();
    motion.stagger.mockClear();
  });

  it("detecta movimiento reducido sin asumir que existe window", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    expect(reducirMovimiento()).toBe(true);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    expect(reducirMovimiento()).toBe(false);
    vi.stubGlobal("window", {});
    expect(reducirMovimiento()).toBe(false);
  });

  it("anima solo los elementos recibidos con desplazamiento tokenizado y stagger acotado", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const elementos = [
      { id: "uno" } as unknown as HTMLElement,
      { id: "dos" } as unknown as HTMLElement,
    ];

    entrarElementos(elementos);

    expect(motion.animate).toHaveBeenCalledTimes(1);
    expect(motion.animate.mock.calls[0]?.[0]).toEqual(elementos);
    expect(motion.animate.mock.calls[0]?.[1]).toEqual({
      opacity: [0, 1],
      transform: ["translateY(8px)", "translateY(0px)"],
    });
    // Hanami (S2/S4): entrada de 280 ms con pausa ma de 80 ms y escalonado de 40 ms (D-112 autoriza las duraciones).
    expect(motion.animate.mock.calls[0]?.[2]).toMatchObject({ duration: 0.28 });
    expect(motion.stagger).toHaveBeenCalledWith(0.04, expect.any(Object));
  });

  it("omite transform cuando el usuario reduce el movimiento", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });

    entrarElementos([{} as unknown as HTMLElement]);

    expect(motion.animate.mock.calls[0]?.[1]).toEqual({ opacity: [0, 1] });
  });

  it("aplica la pausa ma antes del escalonado sin superar la duración de entrada", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });

    entrarElementos([{} as unknown as HTMLElement, {} as unknown as HTMLElement], { retardo: 1 });

    expect(motion.stagger).toHaveBeenCalledWith(0.04, { startDelay: 0.32 });
  });

  it("no invoca Motion para una lista vacía", () => {
    entrarElementos([]);

    expect(motion.animate).not.toHaveBeenCalled();
  });
});
