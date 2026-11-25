import { afterEach, describe, expect, it, vi } from "vitest";
import DespachoSolicitud from "./DespachoSolicitud";

const entorno = vi.hoisted(() => ({
  forzados: {} as Record<number, unknown>,
  indice: 0,
  efectos: [] as Array<() => unknown>,
  definido: {} as Record<number, unknown[]>,
}));

// Orden de los useState: moviles, tripulantes, errorCarga, movilId, filas, error, enviando.
vi.mock("preact/hooks", () => ({
  useState: (valor: unknown) => {
    const posicion = entorno.indice++;
    const fijar = (nuevo: unknown) => {
      (entorno.definido[posicion] ??= []).push(nuevo);
    };
    return [posicion in entorno.forzados ? entorno.forzados[posicion] : valor, fijar];
  },
  useEffect: (efecto: () => unknown) => {
    entorno.efectos.push(efecto);
  },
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

const SOLICITUD = "00000000-0050-4000-8000-0000000000a1";
const MOVIL = { movilId: 7, numero: "M-07", tipoCodigo: "ATS", baseCodigo: "B1", baseNombre: "Base Temuco" };
const TRIPULANTE = { usuarioId: "00000000-0050-4000-8000-000000000001", nombre: "Tripulante Sintético", cargo: "TENS" };

function mostrar(forzados: Record<number, unknown> = {}) {
  entorno.indice = 0;
  entorno.efectos = [];
  entorno.definido = {};
  entorno.forzados = forzados;
  return DespachoSolicitud({ solicitudId: SOLICITUD });
}

// Envía el formulario de despacho con `fetch` respondiendo `cuerpo` con un estado de error.
async function confirmarCon(cuerpo: string) {
  const forzados = {
    0: [MOVIL],
    1: [TRIPULANTE],
    3: "7",
    4: [
      { usuarioId: "00000000-0050-4000-8000-0000000000b1", funcion: "tango" },
      { usuarioId: "00000000-0050-4000-8000-0000000000b2", funcion: "charly" },
    ],
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(cuerpo, { status: 500 })));
  const arbol = mostrar(forzados);
  const formulario = buscar(arbol, ({ type }) => type === "form")[0]!;
  await (formulario.props!.onSubmit as (evento: Event) => Promise<void>)({
    preventDefault: () => undefined,
  } as Event);
}

afterEach(() => vi.unstubAllGlobals());

describe("DespachoSolicitud (CU-07, KIN-014)", () => {
  it("avisa que está cargando mientras llegan móviles y tripulantes", () => {
    expect(texto(mostrar())).toContain("Cargando móviles y tripulantes");
  });

  it("informa que no hay móviles compatibles y deja la solicitud programada (2a)", () => {
    const arbol = mostrar({ 0: [], 1: [TRIPULANTE] });
    expect(texto(arbol)).toContain("No hay móviles disponibles del tipo requerido");
    expect(texto(arbol)).toContain(
      "Administración debe verificar que haya un móvil disponible asignado a una base vigente.",
    );
    expect(buscar(arbol, ({ type }) => type === "form")).toHaveLength(0);
  });

  it("muestra el error de carga como alerta", () => {
    const arbol = mostrar({ 2: "No se pudo completar el despacho. Intente nuevamente." });
    expect(buscar(arbol, ({ props }) => props?.role === "alert")).toHaveLength(1);
  });

  it("ofrece el móvil, dos funciones obligatorias (Tango y Charly) y objetivos de 44 px", () => {
    const arbol = mostrar({ 0: [MOVIL], 1: [TRIPULANTE] });
    expect(texto(arbol)).toContain("M-07 · ATS · Base Temuco");
    expect(texto(arbol)).toContain("Tango (TENS)");
    expect(texto(arbol)).toContain("Charly (conductor)");
    for (const { props } of buscar(arbol, ({ type }) => type === "button")) {
      expect(String(props?.class).split(/\s+/)).toContain("min-h-11");
    }
  });

  it("no ofrece quitar funcionarios con solo las dos filas mínimas", () => {
    const arbol = mostrar({ 0: [MOVIL], 1: [TRIPULANTE] });
    expect(texto(arbol)).not.toContain("Quitar funcionario");
  });

  it("ofrece quitar funcionarios cuando hay más de dos filas", () => {
    const filas = [
      { usuarioId: "", funcion: "tango" },
      { usuarioId: "", funcion: "charly" },
      { usuarioId: "", funcion: "otro" },
    ];
    expect(texto(mostrar({ 0: [MOVIL], 1: [TRIPULANTE], 4: filas }))).toContain("Quitar funcionario 3");
  });

  it("no envía el despacho sin móvil elegido", async () => {
    const solicitar = vi.fn();
    vi.stubGlobal("fetch", solicitar);
    const arbol = mostrar({ 0: [MOVIL], 1: [TRIPULANTE] });
    const formulario = buscar(arbol, ({ type }) => type === "form")[0]!;
    await (formulario.props!.onSubmit as (e: Event) => Promise<void>)({ preventDefault: () => undefined } as Event);
    expect(solicitar).not.toHaveBeenCalled();
  });

  it("carga móviles y tripulantes de la API al montar", async () => {
    const solicitar = vi.fn().mockImplementation(async (url: string) =>
      new Response(JSON.stringify(url.includes("moviles") ? { moviles: [MOVIL] } : { tripulantes: [TRIPULANTE] })),
    );
    vi.stubGlobal("fetch", solicitar);
    mostrar();
    await entorno.efectos[0]!();
    expect(solicitar.mock.calls.map(([url]) => String(url))).toEqual([
      `/api/solicitudes/despacho/moviles?solicitudId=${SOLICITUD}`,
      "/api/solicitudes/despacho/tripulantes",
    ]);
  });

  // Cuerpos de error inesperados del backend: la isla debe tolerarlos sin romper y caer en el mensaje interno.
  it.each(["{}", "null", "<html></html>", '{"error":5}'])(
    "cae en el error interno ante el cuerpo de error %s",
    async (cuerpo) => {
      await confirmarCon(cuerpo);
      expect(entorno.definido[5]?.at(-1)).toBe("No se pudo completar el despacho. Intente nuevamente.");
    },
  );

  it("mantiene el mensaje del código de error conocido del backend", async () => {
    await confirmarCon('{"error":"movil_no_disponible"}');
    expect(entorno.definido[5]?.at(-1)).toBe("Otro usuario despachó ese móvil hace un momento. Elija otro móvil.");
  });
});
