import { describe, expect, it, vi } from "vitest";
import { crearColaMarcas } from "./cola-marcas";

const diferido = () => {
  let resolver!: () => void;
  let rechazar!: (error: Error) => void;
  const promesa = new Promise<void>((si, no) => {
    resolver = si;
    rechazar = no;
  });
  return { promesa, resolver, rechazar };
};

describe("crearColaMarcas", () => {
  it("envía varios ítems a la vez sin esperar al anterior", async () => {
    const envios = [diferido(), diferido()];
    const enviar = vi.fn((clave: string) => envios[clave === "a" ? 0 : 1]!.promesa);
    const cola = crearColaMarcas({ enviar, alFallar: vi.fn() });

    const primero = cola.solicitar("a", true);
    const segundo = cola.solicitar("b", true);

    expect(enviar.mock.calls).toEqual([["a", true], ["b", true]]);
    envios.forEach(({ resolver }) => resolver());
    await Promise.all([primero, segundo]);
  });

  it("no repite envíos en paralelo del mismo ítem y deja la última elección", async () => {
    const envios = [diferido(), diferido()];
    let llamada = 0;
    const enviar = vi.fn((clave: string, marcado: boolean) => {
      expect([clave, typeof marcado]).toEqual(["a", "boolean"]);
      return envios[llamada++]!.promesa;
    });
    const cola = crearColaMarcas({ enviar, alFallar: vi.fn() });

    const fin = cola.solicitar("a", true);
    void cola.solicitar("a", false);
    expect(enviar).toHaveBeenCalledTimes(1);

    envios[0]!.resolver();
    await vi.waitFor(() => expect(enviar).toHaveBeenCalledTimes(2));
    expect(enviar).toHaveBeenLastCalledWith("a", false);
    envios[1]!.resolver();
    await fin;
  });

  it("no envía un segundo cambio si la persona vuelve a la elección que se está guardando", async () => {
    const envio = diferido();
    const enviar = vi.fn(() => envio.promesa);
    const cola = crearColaMarcas({ enviar, alFallar: vi.fn() });

    const fin = cola.solicitar("a", true);
    void cola.solicitar("a", false);
    void cola.solicitar("a", true);
    envio.resolver();
    await fin;

    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("al fallar informa el último valor confirmado por el servidor", async () => {
    const alFallar = vi.fn();
    const cola = crearColaMarcas({ enviar: vi.fn().mockRejectedValue(new Error("red")), alFallar });

    await cola.solicitar("a", true);

    expect(alFallar).toHaveBeenCalledExactlyOnceWith("a", false);
  });

  it("permite reintentar un ítem después de un fallo", async () => {
    const enviar = vi.fn().mockRejectedValueOnce(new Error("red")).mockResolvedValueOnce(undefined);
    const cola = crearColaMarcas({ enviar, alFallar: vi.fn() });

    await cola.solicitar("a", true);
    await cola.solicitar("a", true);

    expect(enviar).toHaveBeenCalledTimes(2);
  });
});
