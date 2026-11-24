import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EvaluacionSolicitud from "./EvaluacionSolicitud";
import type { AccionEvaluacion } from "@/lib/solicitud/evaluacion";

const entorno = vi.hoisted(() => ({
  forzados: {} as Record<number, unknown>,
  indice: 0,
  definido: {} as Record<number, unknown[]>,
}));

// Orden de los useState: accion, programadaPara, motivoRechazoId, servicioNotificado, observacion, errores, enviando, error.
vi.mock("preact/hooks", () => ({
  useState: (valor: unknown) => {
    const posicion = entorno.indice++;
    const fijar = (nuevo: unknown) => {
      (entorno.definido[posicion] ??= []).push(nuevo);
    };
    return [posicion in entorno.forzados ? entorno.forzados[posicion] : valor, fijar];
  },
}));

type Nodo = { type?: unknown; props?: Record<string, unknown> };
const buscar = (nodo: unknown, coincide: (nodo: Nodo) => boolean): Nodo[] => {
  if (Array.isArray(nodo)) return nodo.flatMap((hijo) => buscar(hijo, coincide));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  return [...(coincide(elemento) ? [elemento] : []), ...buscar(elemento.props?.children, coincide)];
};

const SOLICITUD = "00000000-0032-4000-8000-0000000000c1";
const ELEMENTOS: AccionEvaluacion[] = ["evaluar", "programar", "rechazar"];
const FECHA = "2026-03-01T10:00";

function mostrar(forzados: Record<number, unknown> = {}) {
  entorno.forzados = forzados;
  return EvaluacionSolicitud({ solicitudId: SOLICITUD, acciones: ELEMENTOS, motivosRechazo: [] });
}

// Envía el formulario de evaluación con `fetch` respondiendo `cuerpo` con un estado de error.
async function enviarCon(cuerpo: string) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(cuerpo, { status: 500 })));
  const formulario = buscar(mostrar({ 0: "programar", 1: FECHA }), ({ type }) => type === "form")[0]!;
  await (formulario.props!.onSubmit as (evento: Event) => Promise<void>)({
    preventDefault: () => undefined,
  } as Event);
}

beforeEach(() => {
  entorno.indice = 0;
  entorno.definido = {};
});
afterEach(() => vi.unstubAllGlobals());

describe("EvaluacionSolicitud (CU-03, CU-04, CU-06; KIN-010)", () => {
  it("ofrece las acciones disponibles y guarda la evaluación", () => {
    const arbol = mostrar();
    expect(buscar(arbol, ({ type }) => type === "form")).toHaveLength(1);
    const radios = buscar(arbol, ({ props }) => props?.type === "radio");
    expect(radios.map((radio) => radio.props?.value)).toEqual(ELEMENTOS);
    expect(buscar(arbol, ({ props }) => props?.type === "submit")).toHaveLength(1);
  });

  // Cuerpos de error inesperados del backend: la isla debe tolerarlos sin romper y caer en el mensaje interno.
  it.each(["{}", "null", "<html></html>", '{"error":5}'])(
    "cae en el error interno ante el cuerpo de error %s",
    async (cuerpo) => {
      await enviarCon(cuerpo);
      expect(entorno.definido[7]?.at(-1)).toBe("No se pudo actualizar la solicitud. Intente nuevamente.");
    },
  );

  it("mantiene el mensaje del código de error conocido del backend", async () => {
    await enviarCon('{"error":"estado_invalido"}');
    expect(entorno.definido[7]?.at(-1)).toBe("La solicitud ya no está disponible para esta acción.");
  });
});
