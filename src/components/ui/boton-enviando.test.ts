// Hueco de UX declarado en DESIGN.md (Known Gaps, Indicador de carga): solo la bandeja anuncia su
// estado de carga; los formularios que envían algo no muestran el estado de envío. La primitiva
// BotonEnviando deshabilita el botón mientras espera, anuncia «Enviando…» de forma accesible
// (texto secundario con aria-live="polite"), conserva el texto visible final y reaprovecha la barra
// fina del shell (`.barra-carga`); sin spinners que tapen contenido ni bloqueos que impidan leer lo enviado.

import { beforeEach, describe, expect, it, vi } from "vitest";

// Llamado directo como fábrica (estilo de las pruebas de las islas): los hooks se simulan y el
// efecto queda capturado para poder observarlo conectar el estado de envío con la barra del shell.
const efectos = vi.hoisted(() => ({ capturados: [] as (() => void | (() => void))[] }));
vi.mock("preact/hooks", () => ({ useEffect: (fn: () => void | (() => void)) => efectos.capturados.push(fn) }));

import BotonEnviando, { activarBarraCarga } from "./BotonEnviando";
import { BOTON_PRIMARIO } from "./clases";

type Nodo = { type?: unknown; props?: Record<string, unknown> };
const buscar = (nodo: unknown, coincide: (nodo: Nodo) => boolean): Nodo[] => {
  if (Array.isArray(nodo)) return nodo.flatMap((hijo) => buscar(hijo, coincide));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  return [...(coincide(elemento) ? [elemento] : []), ...buscar(elemento.props?.children, coincide)];
};

const botonDe = (arbol: unknown): Nodo => buscar(arbol, ({ type }) => type === "button")[0]!;
const regionVivaDe = (arbol: unknown): Nodo =>
  buscar(arbol, ({ props }) => props?.["aria-live"] === "polite")[0]!;

const base = { children: "Registrar solicitud", class: BOTON_PRIMARIO };

beforeEach(() => {
  efectos.capturados = [];
});

describe("BotonEnviando (DESIGN.md: Acciones y campos, indicador de carga)", () => {
  it("escribe el estado de envío: deshabilita el botón, lo anuncia y muestra «Enviando…»", () => {
    const arbol = BotonEnviando({ ...base, enviando: true });
    const boton = botonDe(arbol);

    expect(boton.props?.disabled).toBe(true);
    expect(boton.props?.["aria-busy"]).toBe(true);
    expect(botonDe(arbol).props?.class).toContain("min-h-11");
    expect(botonDe(arbol).props?.class).toContain("disabled:bg-muted");
    expect(regionVivaDe(arbol).props?.children).toBe("Enviando…");
  });

  it("mantiene el texto visible del botón mientras envía (texto visible conservado por la isla)", () => {
    const arbol = BotonEnviando({
      ...base,
      enviando: true,
      children: [{ type: "span", props: { children: "Registrando solicitud…" } }],
    });

    expect(buscar(arbol, ({ props }) => props?.children === "Registrando solicitud…")).not.toHaveLength(0);
  });

  it("oculta el spinner y restituye el botón cuando termina, sin cambiar el texto final", () => {
    const arbol = BotonEnviando({ ...base, enviando: false });
    const boton = botonDe(arbol);

    expect(boton.props?.disabled).toBe(false);
    expect(boton.props?.["aria-busy"]).toBeUndefined();
    expect(buscar(arbol, ({ type }) => type === "svg")).toHaveLength(0);
    expect(regionVivaDe(arbol).props?.children).toBe("");
  });

  it("pasa el resto de las props del botón sin cambios (type, id, onClick, aria-describedby)", () => {
    const alHacerClic = (): void => undefined;
    const arbol = BotonEnviando({
      ...base,
      enviando: false,
      type: "submit",
      id: "cierre-confirmar-si",
      "aria-describedby": "cierre-razon",
      onClick: alHacerClic,
    });
    const boton = botonDe(arbol);

    expect(boton.props?.type).toBe("submit");
    expect(boton.props?.id).toBe("cierre-confirmar-si");
    expect(boton.props?.["aria-describedby"]).toBe("cierre-razon");
    expect(boton.props?.onClick).toBe(alHacerClic);
  });

  it("deshabilita también ante un disabled propio del llamador", () => {
    expect(botonDe(BotonEnviando({ ...base, enviando: false, disabled: true })).props?.disabled).toBe(true);
  });

  it("activa la barra fina del shell mientras envía y la devuelve al reposo al terminar", () => {
    const barra = { dataset: {} as DOMStringMap };
    const documento = { querySelector: () => barra } as unknown as Document;

    const restaurar = activarBarraCarga(documento);
    expect(barra.dataset.estado).toBe("cargando");
    restaurar();
    expect(barra.dataset.estado).toBe("reposo");
  });

  it("no toca nada cuando el shell no trae la barra (otra vista o pruebas node)", () => {
    const documento = { querySelector: () => null } as unknown as Document;

    expect(activarBarraCarga(documento)()).toBeUndefined();
  });

  it("conecta el efecto del envío con la barra del shell y lo devuelve al reposo al terminar", () => {
    const barra = { dataset: {} as DOMStringMap };
    vi.stubGlobal("document", { querySelector: () => barra });

    BotonEnviando({ ...base, enviando: true });
    expect(efectos.capturados).toHaveLength(1);
    const ejecutar = efectos.capturados[0]!;
    const limpiar = ejecutar() as () => void;
    expect(barra.dataset.estado).toBe("cargando");
    limpiar();
    expect(barra.dataset.estado).toBe("reposo");
    vi.unstubAllGlobals();
  });
});
