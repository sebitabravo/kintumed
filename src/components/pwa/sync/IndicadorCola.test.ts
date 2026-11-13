import { describe, expect, it, vi } from "vitest";
import type { StoreCola } from "@/lib/sync/store-cola";
import IndicadorCola from "./IndicadorCola";

const entorno = vi.hoisted(() => ({ forzados: {} as Record<number, unknown>, indice: 0 }));

// Orden de los useState: estado, store, falloAlmacen, confirmandoDescarte, errorDescarte.
vi.mock("preact/hooks", () => ({
  useState: (valor: unknown) => {
    const posicion = entorno.indice++;
    return [posicion in entorno.forzados ? entorno.forzados[posicion] : valor, vi.fn()];
  },
  useEffect: () => undefined,
}));

type Nodo = { type?: unknown; props?: Record<string, unknown> };
const buscar = (nodo: unknown, coincide: (n: Nodo) => boolean): Nodo[] => {
  if (Array.isArray(nodo)) return nodo.flatMap((hijo) => buscar(hijo, coincide));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  return [...(coincide(elemento) ? [elemento] : []), ...buscar(elemento.props?.children, coincide)];
};
const texto = (nodo: unknown): string => {
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(texto).join("");
  if (!nodo || typeof nodo !== "object") return "";
  return texto((nodo as Nodo).props?.children);
};

const store = { descartarEnRevision: vi.fn() } as unknown as StoreCola;
const ESTADO = { pendientes: 0, enRevision: 2, sincronizando: false };

function mostrar(forzados: Record<number, unknown>) {
  entorno.indice = 0;
  entorno.forzados = forzados;
  return IndicadorCola({ usuarioId: "u", versionManifiesto: "v1" });
}

describe("descarte de eventos en revisión (CU-23, RF-38)", () => {
  it("ofrece descartar solo si hay eventos en revisión", () => {
    const sin = mostrar({ 0: { ...ESTADO, enRevision: 0 }, 1: store });
    expect(buscar(sin, ({ props }) => props?.["data-descartar-revision"] !== undefined)).toHaveLength(0);
    const con = mostrar({ 0: ESTADO, 1: store });
    expect(buscar(con, ({ props }) => props?.["data-descartar-revision"] !== undefined)).toHaveLength(1);
  });

  it("pide confirmación y avisa que no se puede recuperar", () => {
    const arbol = mostrar({ 0: ESTADO, 1: store, 3: true });
    expect(texto(arbol)).toContain("No se pueden recuperar");
    expect(buscar(arbol, ({ props }) => props?.["data-confirmar-descarte"] !== undefined)).toHaveLength(1);
    expect(buscar(arbol, ({ props }) => props?.["data-descartar-revision"] !== undefined)).toHaveLength(0);
  });

  it("descarta en la cola al confirmar", async () => {
    const descartar = vi.fn().mockResolvedValue(2);
    const arbol = mostrar({ 0: ESTADO, 1: { descartarEnRevision: descartar } as unknown as StoreCola, 3: true });
    const confirmar = buscar(arbol, ({ props }) => props?.["data-confirmar-descarte"] !== undefined)[0]!;
    await (confirmar.props!.onClick as () => Promise<void>)();
    expect(descartar).toHaveBeenCalledTimes(1);
  });

  it("muestra una alerta si el descarte falla", () => {
    const arbol = mostrar({ 0: ESTADO, 1: store, 4: true });
    expect(buscar(arbol, ({ props }) => props?.role === "alert").map(texto).join(" ")).toContain("No se pudo descartar");
  });
});
