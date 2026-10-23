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
      transform: ["translateY(4px)", "translateY(0px)"],
    });
    expect(motion.animate.mock.calls[0]?.[2]).toMatchObject({ duration: 0.24 });
    expect(motion.stagger).toHaveBeenCalledWith(0.024, expect.any(Object));
  });

  it("omite transform cuando el usuario reduce el movimiento", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });

    entrarElementos([{} as unknown as HTMLElement]);

    expect(motion.animate.mock.calls[0]?.[1]).toEqual({ opacity: [0, 1] });
  });

  it("limita el retardo inicial para reservar 24 ms de stagger dentro de 240 ms", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });

    entrarElementos([{} as unknown as HTMLElement, {} as unknown as HTMLElement], { retardo: 1 });

    expect(motion.stagger).toHaveBeenCalledWith(0.024, { startDelay: 0.216 });
  });

  it("no invoca Motion para una lista vacía", () => {
    entrarElementos([]);

    expect(motion.animate).not.toHaveBeenCalled();
  });
});
