import { describe, expect, it, vi } from "vitest";
import RegistroSignosIncidente from "./RegistroSignosIncidente";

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
    maxLength?: number;
    autoComplete?: string;
    id?: string;
    onSubmit?: (evento: Event) => void | Promise<void>;
  };
};

function buscarTextarea(nodo: unknown): Nodo | undefined {
  if (Array.isArray(nodo)) {
    for (const hijo of nodo) {
      const encontrado = buscarTextarea(hijo);
      if (encontrado) return encontrado;
    }
  }
  if (!nodo || typeof nodo !== "object") return;
  const elemento = nodo as Nodo;
  return elemento.type === "textarea" ? elemento : buscarTextarea(elemento.props?.children);
}

it("deja que el formulario valide la descripción en vez de truncarla en el campo", () => {
  const formulario = RegistroSignosIncidente({
    atencionId: "atencion-demo",
    usuarioId: "usuario-demo",
    versionManifiesto: "demo",
    estadoAtencion: "en_curso",
    tipos: [{ id: 3, nombre: "Vía cortada" }],
  });

  const textarea = buscarTextarea(formulario);
  expect(textarea).toBeDefined();
  expect(textarea?.props?.maxLength).toBeUndefined();
});

function buscar(nodo: unknown, coincide: (elemento: Nodo) => boolean): Nodo[] {
  if (Array.isArray(nodo)) return nodo.flatMap((hijo) => buscar(hijo, coincide));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  return [
    ...(coincide(elemento) ? [elemento] : []),
    ...buscar(elemento.props?.children, coincide),
  ];
}

function texto(nodo: unknown): string {
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(texto).join("");
  if (!nodo || typeof nodo !== "object") return "";
  return texto((nodo as Nodo).props?.children);
}

const propsCerrada = {
  atencionId: "00000000-0156-4000-8000-000000000020",
  usuarioId: "00000000-0156-4000-8000-000000000021",
  versionManifiesto: "v1",
  estadoAtencion: "cerrada",
  tipos: [{ id: 3, nombre: "Vía cortada" }],
};

describe("RegistroSignosIncidente en cerrada (issue 156)", () => {
  it("no muestra formularios vacíos ni permite registros después del cierre", async () => {
    fijar.mockClear();
    const arbol = RegistroSignosIncidente(propsCerrada);
    const formularios = buscar(arbol, (elemento) => elemento.type === "form");
    for (const formulario of formularios) await formulario.props?.onSubmit?.(new Event("submit"));
    expect(formularios).toHaveLength(0);
    expect(texto(arbol)).toContain("La atención está cerrada. No se pueden registrar controles de signos.");
    expect(texto(arbol)).toContain("La atención está cerrada. No se pueden registrar incidentes en ruta.");
    expect(fijar).not.toHaveBeenCalled();
  });

  it("sigue mostrando el control mientras la atención está entregada (D-106.3)", () => {
    const arbol = RegistroSignosIncidente({ ...propsCerrada, estadoAtencion: "entregada" });
    const control = buscar(arbol, (elemento) => elemento.props?.id === "form-control")[0];
    const incidente = buscar(arbol, (elemento) => elemento.props?.id === "form-incidente")[0];
    expect(control).toBeDefined();
    expect(incidente).toBeDefined();
  });

  it("muestra contador de caracteres vivo y dispara actualización al editar la descripción del incidente", () => {
    fijar.mockClear();
    const arbol = RegistroSignosIncidente({ ...propsCerrada, estadoAtencion: "en_curso" });
    expect(texto(arbol)).toContain("0 / 200");
    const textarea = buscarTextarea(arbol) as { props?: { onInput?: (e: { currentTarget: { value: string } }) => void } };
    textarea.props?.onInput?.({ currentTarget: { value: "Descripción válida sintética" } });
    expect(fijar).toHaveBeenCalledWith("Descripción válida sintética");
  });
});
