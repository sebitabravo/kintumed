import { describe, expect, it, vi } from "vitest";
import type { EventoCola } from "@/lib/sync/cola";
import type { StoreCola } from "@/lib/sync/store-cola";
import CierreAtencion from "./CierreAtencion";

const sustitutos = vi.hoisted(() => ({ forzados: {} as Record<number, unknown>, indice: 0 }));

// Orden de los useState del componente: store, colaFallida, eventos, servidor, confirmando, enviando, aviso.
vi.mock("preact/hooks", () => ({
  useState: (valor: unknown) => {
    const posicion = sustitutos.indice++;
    return [posicion in sustitutos.forzados ? sustitutos.forzados[posicion] : valor, () => undefined];
  },
  useEffect: () => undefined,
}));

const ATENCION_ID = "00000000-0025-4000-8000-000000000201";
const BASE = {
  atencionId: ATENCION_ID,
  usuarioId: "00000000-0025-4000-8000-000000000202",
  versionManifiesto: "v1",
  estadoAtencion: "entregada",
  solicitudEstado: "entregada",
  faltantes: [] as string[] | null,
};

type Nodo = { type?: unknown; props?: Record<string, unknown> };

const buscarNodos = (nodo: unknown, coincide: (elemento: Nodo) => boolean): Nodo[] => {
  if (Array.isArray(nodo)) return nodo.flatMap((hijo) => buscarNodos(hijo, coincide));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  if (typeof elemento.type === "function") {
    return buscarNodos((elemento.type as (props: unknown) => unknown)(elemento.props ?? {}), coincide);
  }
  return [
    ...(coincide(elemento) ? [elemento] : []),
    ...buscarNodos(elemento.props?.children, coincide),
  ];
};

const textoNodo = (nodo: unknown): string => {
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(textoNodo).join("");
  if (!nodo || typeof nodo !== "object") return "";
  return textoNodo((nodo as Nodo).props?.children);
};

function mostrar(props: Partial<typeof BASE> = {}, forzados: Record<number, unknown> = {}) {
  sustitutos.indice = 0;
  sustitutos.forzados = forzados;
  return CierreAtencion({ ...BASE, ...props });
}

const botonCerrar = (arbol: unknown) => buscarNodos(arbol, ({ props }) => props?.id === "cierre-cerrar")[0];
const store = { encolar: async () => undefined } as unknown as StoreCola;
const cierreEnCola = (estado: EventoCola["estado"]): EventoCola =>
  ({ id: "e1", agregadoId: ATENCION_ID, tipo: "cerrar_atencion", estado }) as EventoCola;

describe("CierreAtencion (KIN-025, CU-21, CU-23)", () => {
  it("lista los 11 registros del cierre con su estado", () => {
    const arbol = mostrar({ faltantes: ["hito_disponible", "control_signos"] }, { 0: store });
    const items = buscarNodos(arbol, ({ type }) => type === "li");
    expect(items).toHaveLength(11);
    const estados = items.map(({ props }) => props?.["data-estado"]);
    expect(estados.filter((estado) => estado === "falta")).toHaveLength(2);
    expect(estados.filter((estado) => estado === "registrado")).toHaveLength(9);
  });

  it("deshabilita el cierre mientras falte algo y explica cuántos registros faltan", () => {
    const arbol = mostrar({ faltantes: ["hito_disponible", "control_signos"] }, { 0: store });
    expect(botonCerrar(arbol)?.props?.disabled).toBe(true);
    expect(textoNodo(arbol)).toContain("Faltan 2 registros para cerrar la atención.");
  });

  it("habilita el cierre sin faltantes y con la cola abierta", () => {
    const arbol = mostrar({}, { 0: store });
    expect(botonCerrar(arbol)?.props?.disabled).toBe(false);
    expect(textoNodo(arbol)).toContain("Todo está guardado. Puede cerrar la atención.");
  });

  it("descuenta de los faltantes lo que ya está pendiente en la cola", () => {
    const pendiente = { id: "e2", agregadoId: ATENCION_ID, tipo: "hito_disponible", estado: "pendiente" } as EventoCola;
    const arbol = mostrar({ faltantes: ["hito_disponible"] }, { 0: store, 2: [pendiente] });
    const item = buscarNodos(arbol, ({ props }) => props?.["data-estado"] === "pendiente");
    expect(item).toHaveLength(1);
    expect(botonCerrar(arbol)?.props?.disabled).toBe(false);
  });

  it("no ofrece otro cierre si el cierre ya está en la cola", () => {
    const arbol = mostrar({}, { 0: store, 2: [cierreEnCola("pendiente")] });
    expect(botonCerrar(arbol)?.props?.disabled).toBe(true);
    expect(textoNodo(arbol)).toContain("El cierre ya está guardado y se enviará con señal.");
  });

  it("avisa con una alerta cuando el servidor no aceptó el cierre y deja reintentar", () => {
    const arbol = mostrar({}, { 0: store, 2: [cierreEnCola("en_revision")] });
    const alertas = buscarNodos(arbol, ({ props }) => props?.role === "alert");
    expect(alertas.map(textoNodo).join(" ")).toContain("El servidor no aceptó el cierre.");
    expect(botonCerrar(arbol)?.props?.disabled).toBe(false);
  });

  it("bloquea el cierre y alerta si el servidor no pudo calcular lo que falta", () => {
    const arbol = mostrar({ faltantes: null }, { 0: store, 3: { estado: "entregada", faltantes: null } });
    expect(botonCerrar(arbol)?.props?.disabled).toBe(true);
    expect(textoNodo(arbol)).toContain("No se pudo cargar lo que falta para el cierre.");
  });

  it("no ofrece cierre si el traslado está suspendido y explica que cierra con Disponible", () => {
    const arbol = mostrar({ solicitudEstado: "suspendida", estadoAtencion: "despachada" }, { 0: store });
    expect(botonCerrar(arbol)).toBeUndefined();
    expect(textoNodo(arbol)).toContain("la atención se cierra al registrar «Disponible»");
  });

  it("muestra la atención cerrada sin botón de cierre", () => {
    const arbol = mostrar({ estadoAtencion: "cerrada" }, { 0: store });
    expect(botonCerrar(arbol)).toBeUndefined();
    expect(textoNodo(arbol)).toContain("La atención está cerrada.");
  });

  it("pide confirmación antes de encolar el cierre", () => {
    const arbol = mostrar({}, { 0: store, 4: true });
    expect(botonCerrar(arbol)).toBeUndefined();
    expect(textoNodo(arbol)).toContain("¿Desea cerrar la atención?");
    const ids = buscarNodos(arbol, ({ type }) => type === "button").map(({ props }) => props?.id);
    expect(ids).toEqual(["cierre-confirmar-si", "cierre-confirmar-no"]);
  });

  it("mantiene objetivos táctiles de 44 px y nunca dice recepción confirmada", () => {
    const arbol = mostrar({ faltantes: ["entrega"] }, { 0: store });
    for (const { props } of buscarNodos(arbol, ({ type }) => type === "button")) {
      expect(String(props?.class).split(/\s+/)).toContain("min-h-11");
    }
    expect(textoNodo(arbol).toLowerCase()).not.toContain("recepción confirmada");
  });
});

describe("CierreAtencion sin cola local (RF-38, respaldo)", () => {
  it("permite cerrar enviando directo cuando la cola no abre", () => {
    const arbol = mostrar({}, { 1: true });
    expect(botonCerrar(arbol)?.props?.disabled).toBe(false);
    expect(textoNodo(arbol)).toContain("se enviará directamente al servidor");
  });

  it("sigue bloqueando el cierre mientras la cola abre y no ha fallado", () => {
    expect(botonCerrar(mostrar({}))?.props?.disabled).toBe(true);
  });
});
