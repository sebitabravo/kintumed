import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("preact/hooks", () => ({
  useState: (valor: unknown) => [valor, () => undefined],
  useEffect: () => undefined,
}));

import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll } from "vitest";
import CelebracionAstro from "./Celebracion.astro";
import Celebracion, { planificarDisparo } from "./Celebracion";
import {
  entrarElementos,
  fundidoFiltro,
  morfoEtiqueta,
  reducirMovimiento,
  revelarTitulo,
} from "./movimiento";

type Nodo = {
  type?: string | ((props: Record<string, unknown>) => unknown);
  props?: Record<string, unknown>;
};

const buscarNodos = (nodo: unknown, coincide: (elemento: Nodo) => boolean): Nodo[] => {
  if (Array.isArray(nodo)) return nodo.flatMap((hijo) => buscarNodos(hijo, coincide));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  if (typeof elemento.type === "function") {
    return buscarNodos(elemento.type(elemento.props ?? {}), coincide);
  }
  return [
    ...(coincide(elemento) ? [elemento] : []),
    ...buscarNodos(elemento.props?.children, coincide),
  ];
};

const botones = (nodo: unknown): Nodo[] => buscarNodos(nodo, ({ type }) => type === "button");

const textoNodo = (nodo: unknown): string => {
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(textoNodo).join("");
  if (!nodo || typeof nodo !== "object") return "";
  return textoNodo((nodo as Nodo).props?.children);
};

// Sustituto mínimo de HTMLElement: morfoEtiqueta y fundidoFiltro solo leen atributos y texto.
const crearEtiqueta = (): HTMLElement & { atributos: Map<string, string> } => {
  const atributos = new Map<string, string>();
  return {
    atributos,
    textContent: "",
    querySelector: () => null,
    setAttribute: (nombre: string, valor: string) => void atributos.set(nombre, valor),
    removeAttribute: (nombre: string) => void atributos.delete(nombre),
  } as unknown as HTMLElement & { atributos: Map<string, string> };
};

const conMovimiento = () => vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
const conMovimientoReducido = () => vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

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
    conMovimiento();

    entrarElementos([{} as unknown as HTMLElement, {} as unknown as HTMLElement], { retardo: 1 });

    expect(motion.stagger).toHaveBeenCalledWith(0.04, { startDelay: 0.32 });
  });

  it("deja una pausa ma entre grupos de escalonado", () => {
    conMovimiento();
    const elementos = Array.from({ length: 12 }, () => ({} as unknown as HTMLElement));

    entrarElementos(elementos);

    expect(motion.animate).toHaveBeenCalledTimes(2);
    expect(motion.stagger).toHaveBeenNthCalledWith(1, 0.04, { startDelay: 0.08 });
    expect(motion.stagger).toHaveBeenNthCalledWith(2, 0.04, { startDelay: 0.16 });
  });

  it("no invoca Motion para una lista vacía", () => {
    entrarElementos([]);

    expect(motion.animate).not.toHaveBeenCalled();
  });

  it("revela el título subiendo desde la máscara en la duración lenta", () => {
    conMovimiento();

    revelarTitulo({} as unknown as HTMLElement);

    expect(motion.animate).toHaveBeenCalledTimes(1);
    expect(motion.animate.mock.calls[0]?.[1]).toEqual({
      transform: ["translateY(110%)", "translateY(0)"],
    });
    expect(motion.animate.mock.calls[0]?.[2]).toMatchObject({ duration: 0.36, delay: 0.12 });
  });

  it("muestra el título estático con movimiento reducido", () => {
    conMovimientoReducido();

    revelarTitulo({} as unknown as HTMLElement);

    expect(motion.animate.mock.calls[0]?.[1]).toEqual({ opacity: [1, 1] });
    expect(motion.animate.mock.calls[0]?.[2]).toMatchObject({ duration: 0 });
  });

  it("funde el texto del morfo y lo actualiza tras la trama", () => {
    conMovimiento();
    vi.useFakeTimers();
    const etiqueta = crearEtiqueta();

    const limpiar = morfoEtiqueta(etiqueta, "Despachada");

    expect(etiqueta.atributos.get("data-morfo-cambia")).toBe("true");
    expect(etiqueta.textContent).toBe("");
    vi.advanceTimersByTime(140);
    expect(etiqueta.textContent).toBe("Despachada");
    expect(etiqueta.atributos.has("data-morfo-cambia")).toBe(false);
    limpiar();
    expect(etiqueta.atributos.has("data-morfo-cambia")).toBe(false);
  });

  it("permite cancelar el morfo antes de cambiar el texto", () => {
    conMovimiento();
    vi.useFakeTimers();
    const etiqueta = crearEtiqueta();

    const limpiar = morfoEtiqueta(etiqueta, "Despachada");
    limpiar();
    vi.advanceTimersByTime(200);

    expect(etiqueta.textContent).toBe("");
    expect(etiqueta.atributos.has("data-morfo-cambia")).toBe(false);
  });

  it("fija el texto del morfo al instante con movimiento reducido", () => {
    conMovimientoReducido();
    const etiqueta = crearEtiqueta();

    morfoEtiqueta(etiqueta, "Entregada");

    expect(etiqueta.textContent).toBe("Entregada");
    expect(etiqueta.atributos.size).toBe(0);
  });

  it("apaga la lista mientras se reconstruye y la enciende al terminar el fundido", () => {
    conMovimiento();
    vi.useFakeTimers();
    const lista = crearEtiqueta();
    const reconstruir = vi.fn();

    fundidoFiltro(lista, reconstruir);

    expect(lista.atributos.get("data-filtrando")).toBe("true");
    expect(reconstruir).not.toHaveBeenCalled();
    vi.advanceTimersByTime(280);
    expect(reconstruir).toHaveBeenCalledTimes(1);
    expect(lista.atributos.get("data-filtrando")).toBe("false");
  });

  it("permite cancelar el fundido dejando la lista visible sin reconstruir", () => {
    conMovimiento();
    vi.useFakeTimers();
    const lista = crearEtiqueta();
    const reconstruir = vi.fn();

    const limpiar = fundidoFiltro(lista, reconstruir);
    limpiar();
    vi.advanceTimersByTime(400);

    expect(reconstruir).not.toHaveBeenCalled();
    expect(lista.atributos.get("data-filtrando")).toBe("false");
  });

  it("reconstruye la lista filtrada de inmediato con movimiento reducido", () => {
    conMovimientoReducido();
    const lista = crearEtiqueta();
    const reconstruir = vi.fn();

    fundidoFiltro(lista, reconstruir);

    expect(reconstruir).toHaveBeenCalledTimes(1);
    expect(lista.atributos.size).toBe(0);
  });
});

describe("celebración", () => {
  beforeEach(() => {
    motion.animate.mockClear();
    motion.stagger.mockClear();
  });

  it("dispara una fase nueva y no repite la misma fase mientras sigue visible", () => {
    expect(planificarDisparo(null, { visible: true, fase: "alta" })).toBe("alta");
    expect(planificarDisparo("alta", { visible: true, fase: "alta" })).toBe("alta");
  });

  it("redipara cuando cambia la fase del hito confirmado", () => {
    expect(planificarDisparo("alta", { visible: true, fase: "despacho" })).toBe("despacho");
  });

  it("apaga la escena al cerrar y la deja lista para volver a disparar", () => {
    expect(planificarDisparo("alta", { visible: false, fase: "alta" })).toBe(null);
    expect(planificarDisparo(null, { visible: true, fase: "alta" })).toBe("alta");
  });

  it("no dispara nada sin fase confirmada", () => {
    expect(planificarDisparo(null, { visible: true })).toBe(null);
  });

  it("no renderiza nada cuando está apagada", () => {
    expect(Celebracion({ visible: false, titulo: "Alta confirmada" })).toBe(null);
  });

  it("renderiza la escena en reposo con el estado y el texto recibidos", () => {
    const elemento = Celebracion({ visible: true, titulo: "Alta confirmada", detalle: "Folio 10031" });
    const raiz = buscarNodos(elemento, ({ props }) => props?.role === "status")[0];

    expect(raiz).toBeTruthy();
    expect(buscarNodos(raiz, ({ props }) => props?.["data-fase"] === "reposo")).toHaveLength(1);
    expect(textoNodo(raiz)).toContain("Alta confirmada");
    expect(textoNodo(raiz)).toContain("Folio 10031");
    const check = buscarNodos(raiz, ({ props }) => String(props?.class).includes("check-sutil"))[0];
    expect(String(check?.props?.class)).not.toContain("activo");
    expect(botones(raiz)).toHaveLength(0);
  });

  it("ofrece un cierre táctil de 44 px solo con onCerrar y lo cablea", () => {
    const cerrar = vi.fn();
    const conCierre = Celebracion({ visible: true, titulo: "Entrega confirmada", onCerrar: cerrar });
    const abiertos = botones(conCierre);

    expect(abiertos).toHaveLength(1);
    expect(textoNodo(abiertos[0])).toBe("Cerrar");
    expect(String(abiertos[0].props?.class)).toContain("min-h-11");
    (abiertos[0].props?.onClick as () => void)();
    expect(cerrar).toHaveBeenCalledTimes(1);

    expect(botones(Celebracion({ visible: true, titulo: "Entrega confirmada" }))).toHaveLength(0);
  });

  it("decora la escena y el check sin exponerlos a lectores de pantalla", () => {
    const elemento = Celebracion({ visible: true, titulo: "Alta confirmada", fase: "llegada" });
    const decorativos = buscarNodos(elemento, ({ props }) => props?.["aria-hidden"] === "true");

    expect(decorativos.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Celebración.astro", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
  });

  it("renderiza el marcado estático en reposo sin depender del navegador", async () => {
    const html = await container.renderToString(CelebracionAstro, {
      props: { visible: true, titulo: "Alta confirmada", detalle: "Folio 10031" },
    });

    expect(html).toContain('role="status"');
    expect(html).toContain('data-fase="reposo"');
    expect(html).toContain("Alta confirmada");
    expect(html).toContain("Folio 10031");
  });

  it("no marca nada en el HTML cuando la celebración está apagada", async () => {
    const html = await container.renderToString(CelebracionAstro, {
      props: { visible: false, titulo: "Alta confirmada" },
    });

    expect(html).not.toContain('role="status"');
    expect(html).not.toContain("celebracion-escena");
  });
});
