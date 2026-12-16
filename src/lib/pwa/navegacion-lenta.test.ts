import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cargarConRespaldo, leerPaginaGuardada } from "./navegacion-lenta";

describe("cargarConRespaldo", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("usa la red si responde a tiempo y no lee la copia", async () => {
    const leerCopia = vi.fn();
    expect(await cargarConRespaldo({ cargar: async () => undefined, leerCopia, esperaMs: 4000 })).toBeNull();
    expect(leerCopia).not.toHaveBeenCalled();
  });

  it("entrega la copia cuando la red queda en silencio", async () => {
    const resultado = cargarConRespaldo({
      cargar: () => new Promise(() => undefined),
      leerCopia: async () => "copia",
      esperaMs: 4000,
    });
    await vi.advanceTimersByTimeAsync(4000);
    expect(await resultado).toBe("copia");
  });

  it("sin copia sigue esperando a la red", async () => {
    let responder!: () => void;
    const terminado = vi.fn();
    const resultado = cargarConRespaldo({
      cargar: () => new Promise<void>((resolver) => { responder = resolver; }),
      leerCopia: async () => null,
      esperaMs: 4000,
    }).then(terminado);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(terminado).not.toHaveBeenCalled();
    responder();
    await resultado;
    expect(terminado).toHaveBeenCalledWith(null);
  });

  it("propaga el fallo de la red para que el navegador cargue la página completa", async () => {
    await expect(cargarConRespaldo({
      cargar: async () => { throw new Error("red"); },
      leerCopia: async () => "copia",
      esperaMs: 4000,
    })).rejects.toThrow("red");
  });
});

describe("leerPaginaGuardada", () => {
  const url = new URL("https://kintumed.test/pwa/atenciones/?a=1");
  const almacen = (paginas: Record<string, Record<string, Response>>) => ({
    keys: async () => Object.keys(paginas),
    open: async (nombre: string) => ({ match: async (clave: string) => paginas[nombre]?.[clave] }) as unknown as Cache,
  });

  it("busca la ruta sin parámetros solo en el caché de páginas de la PWA", async () => {
    const clave = "https://kintumed.test/pwa/atenciones";
    expect(await leerPaginaGuardada(url, almacen({
      "otro-cache": { [clave]: new Response("ajena") },
      "kintumed-pwa-paginas-x": { [clave]: new Response("<h1>Lista</h1>") },
    }))).toBe("<h1>Lista</h1>");
  });

  it("devuelve null si la página no está guardada", async () => {
    expect(await leerPaginaGuardada(url, almacen({ "kintumed-pwa-paginas-x": {} }))).toBeNull();
  });
});
