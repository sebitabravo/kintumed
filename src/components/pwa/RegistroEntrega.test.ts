import { describe, expect, it, vi } from "vitest";
import RegistroEntrega from "./RegistroEntrega";

const fijar = vi.hoisted(() => vi.fn());

vi.mock("preact/hooks", () => ({
  useState: (inicial: unknown) => [inicial, fijar],
  useEffect: vi.fn(),
  useRef: (inicial: unknown) => ({ current: inicial }),
}));

type Nodo = {
  type?: string;
  props?: {
    children?: unknown;
    autoComplete?: string;
    id?: string;
    onSubmit?: (evento: Event) => void | Promise<void>;
    disabled?: boolean;
  };
};

function buscar(nodo: unknown, coincide: (elemento: Nodo) => boolean): Nodo[] {
  if (Array.isArray(nodo)) return nodo.flatMap((hijo) => buscar(hijo, coincide));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  return [
    ...(coincide(elemento) ? [elemento] : []),
    ...buscar(elemento.props?.children, coincide),
  ];
}

const texto = (nodo: unknown): string => {
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(texto).join("");
  if (!nodo || typeof nodo !== "object") return "";
  return texto((nodo as Nodo).props?.children);
};

const propsBase = {
  atencionId: "00000000-0156-4000-8000-000000000010",
  usuarioId: "00000000-0156-4000-8000-000000000011",
  versionManifiesto: "v1",
  estadoAtencion: "entregada",
  hitoEntregaRegistrado: true,
  recintos: [{ id: 1, nombre: "Recinto sintético" }],
  destinoRecintoId: 1,
  receptorRegistrado: false,
};

describe("RegistroEntrega (issue 156)", () => {
  it("no valida ni encola si la atención está cerrada", async () => {
    fijar.mockClear();
    const arbol = RegistroEntrega({ ...propsBase, estadoAtencion: "cerrada" });
    const formulario = buscar(arbol, (elemento) => elemento.type === "form")[0];
    await formulario?.props?.onSubmit?.(new Event("submit"));
    expect(fijar).not.toHaveBeenCalled();
  });

  it("marca el formulario para que el navegador no restaure controles habilitados", () => {
    const arbol = RegistroEntrega({ ...propsBase, estadoAtencion: "cerrada" });
    const formulario = buscar(arbol, (elemento) => elemento.type === "form")[0];
    expect(formulario?.props?.autoComplete).toBe("off");
    expect(formulario?.props?.id).toBe("form-entrega");
  });

  it("muestra la entrega registrada y no ofrece un envío vacío si el receptor ya está", () => {
    const arbol = RegistroEntrega({ ...propsBase, receptorRegistrado: true });
    expect(texto(arbol)).toContain("La entrega y el receptor ya están registrados.");
    expect(buscar(arbol, (elemento) => elemento.props?.id === "entrega-enviar")).toHaveLength(0);
  });

  it("sigue ofreciendo el formulario cuando la entrega está en curso y el receptor falta", () => {
    const arbol = RegistroEntrega({ ...propsBase, estadoAtencion: "en_curso", hitoEntregaRegistrado: false });
    expect(texto(arbol)).not.toContain("La entrega y el receptor ya están registrados.");
    expect(buscar(arbol, (elemento) => elemento.props?.id === "entrega-enviar")).toHaveLength(1);
  });
});
