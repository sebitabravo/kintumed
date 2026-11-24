import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FijarProgramacion from "./FijarProgramacion";

const entorno = vi.hoisted(() => ({
  forzados: {} as Record<number, unknown>,
  indice: 0,
  definido: {} as Record<number, unknown[]>,
}));

// Orden de los useState: valor, error, enviando.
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

const SOLICITUD = "00000000-0036-4000-8000-0000000000d1";
const FECHA = "2026-03-01T10:00";

// Envía el formulario de programación con `fetch` respondiendo `cuerpo` con un estado de error.
async function enviarCon(cuerpo: string) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(cuerpo, { status: 500 })));
  const isla = FijarProgramacion({ solicitudId: SOLICITUD });
  const formulario = buscar(isla, ({ type }) => type === "form")[0]!;
  await (formulario.props!.onSubmit as (evento: Event) => Promise<void>)({
    preventDefault: () => undefined,
  } as Event);
}

beforeEach(() => {
  entorno.forzados = { 0: FECHA };
  entorno.indice = 0;
  entorno.definido = {};
});
afterEach(() => vi.unstubAllGlobals());

describe("FijarProgramacion (RF-25, CU-06)", () => {
  it("fija la fecha con el campo de programación y el botón de guardado", () => {
    const arbol = FijarProgramacion({ solicitudId: SOLICITUD });
    expect(buscar(arbol, ({ props }) => props?.id === "programacion-fecha")).toHaveLength(1);
    expect(buscar(arbol, ({ props }) => props?.id === "programacion-guardar")).toHaveLength(1);
  });

  // Cuerpos de error inesperados del backend: la isla debe tolerarlos sin romper y caer en el mensaje interno.
  it.each(["{}", "null", "<html></html>", '{"error":5}'])(
    "cae en el error interno ante el cuerpo de error %s",
    async (cuerpo) => {
      await enviarCon(cuerpo);
      expect(entorno.definido[1]?.at(-1)).toBe("No se pudo guardar la fecha. Intente nuevamente.");
    },
  );

  it("mantiene el mensaje del código de error conocido del backend", async () => {
    await enviarCon('{"error":"estado_invalido"}');
    expect(entorno.definido[1]?.at(-1)).toBe(
      "La solicitud ya tiene fecha o no está programada. Recargue la página para ver su estado.",
    );
  });
});
