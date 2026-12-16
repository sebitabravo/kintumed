import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventoCola } from "@/lib/sync/cola";
import CierreAtencion from "./CierreAtencion";

type Estado = { pendientes: number; enRevision: number; sincronizando: boolean };

const entorno = vi.hoisted(() => ({
  efectos: [] as Array<() => unknown>,
  setters: [] as Array<ReturnType<typeof vi.fn>>,
  abrir: undefined as unknown as (...args: unknown[]) => Promise<unknown>,
}));

vi.mock("preact/hooks", () => ({
  useState: (valor: unknown) => {
    const set = vi.fn();
    entorno.setters.push(set);
    return [valor, set];
  },
  useEffect: (efecto: () => unknown) => {
    entorno.efectos.push(efecto);
  },
}));

vi.mock("./sync/abrirStoreCola", () => ({
  abrirStoreCola: (...args: unknown[]) => entorno.abrir(...args),
}));

const ATENCION_ID = "00000000-0025-4000-8000-000000000201";
const PROPS = {
  atencionId: ATENCION_ID,
  usuarioId: "00000000-0025-4000-8000-000000000202",
  versionManifiesto: "v1",
  estadoAtencion: "entregada",
  solicitudEstado: "entregada",
  faltantes: ["hito_disponible"] as string[] | null,
};

const respuesta = (estado: string, faltantes: string[]) =>
  new Response(JSON.stringify({ estado, faltantes }), { status: 200 });

const vaciar = () => new Promise((resolver) => setTimeout(resolver, 0));

function montar() {
  entorno.efectos = [];
  entorno.setters = [];
  CierreAtencion(PROPS);
  return entorno.efectos[0]!();
}

function storeFalso() {
  let oyente: ((estado: Estado) => void) | null = null;
  const store = {
    suscribirse: (fn: (estado: Estado) => void) => {
      oyente = fn;
      return () => undefined;
    },
    leerEventos: vi.fn(async (): Promise<EventoCola[]> => []),
  };
  return { store, emitir: (estado: Estado) => oyente?.(estado) };
}

const recarga = vi.fn();

beforeEach(() => {
  vi.stubGlobal("window", { location: { reload: recarga } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  recarga.mockReset();
});

describe("efectos de CierreAtencion (KIN-025, RF-38)", () => {
  it("pide el resumen al abrir la cola, porque ya pudo sincronizar lo pendiente", async () => {
    const { store } = storeFalso();
    entorno.abrir = async () => store;
    const solicitar = vi.fn().mockResolvedValue(respuesta("entregada", []));
    vi.stubGlobal("fetch", solicitar);

    montar();
    await vaciar();

    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(solicitar.mock.calls[0]?.[0]).toBe(`/api/atenciones/${ATENCION_ID}/cierre`);
    expect(solicitar.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it("vuelve a pedir el resumen cuando la cola termina de enviar", async () => {
    const { store, emitir } = storeFalso();
    entorno.abrir = async () => store;
    const solicitar = vi.fn().mockImplementation(async () => respuesta("entregada", []));
    vi.stubGlobal("fetch", solicitar);

    montar();
    await vaciar();
    emitir({ pendientes: 2, enRevision: 0, sincronizando: true });
    emitir({ pendientes: 0, enRevision: 0, sincronizando: false });
    await vaciar();

    expect(solicitar).toHaveBeenCalledTimes(2);
  });

  it("conserva como aceptado lo que sale de la cola hasta que el servidor lo confirme", async () => {
    const { store, emitir } = storeFalso();
    entorno.abrir = async () => store;
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => respuesta("entregada", ["hito_disponible"])));
    const enviado = { id: "e-1", agregadoId: ATENCION_ID, tipo: "hito_disponible", estado: "pendiente" } as EventoCola;

    montar();
    await vaciar();
    store.leerEventos.mockResolvedValueOnce([enviado]);
    emitir({ pendientes: 1, enRevision: 0, sincronizando: true });
    await vaciar();
    emitir({ pendientes: 0, enRevision: 0, sincronizando: false });
    await vaciar();

    const actualizar = entorno.setters.at(-1)!.mock.calls.at(-1)?.[0] as (previos: EventoCola[]) => EventoCola[];
    expect(actualizar([])).toEqual([enviado]);
  });

  it("recarga la ficha cuando el servidor informa la atención cerrada", async () => {
    const { store } = storeFalso();
    entorno.abrir = async () => store;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuesta("cerrada", [])));

    montar();
    await vaciar();

    expect(recarga).toHaveBeenCalledTimes(1);
  });

  it("no recarga si el resumen falla y conserva el último dato", async () => {
    const { store } = storeFalso();
    entorno.abrir = async () => store;
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("sin red")));

    montar();
    await vaciar();

    expect(recarga).not.toHaveBeenCalled();
  });

  it("marca la cola como fallida si no se puede abrir", async () => {
    entorno.abrir = async () => {
      throw new Error("idb bloqueado");
    };
    vi.stubGlobal("fetch", vi.fn());

    montar();
    await vaciar();

    expect(entorno.setters[1]).toHaveBeenCalledWith(true);
  });

  it("deja de actualizar el estado tras desmontar", async () => {
    const { store } = storeFalso();
    entorno.abrir = async () => store;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuesta("entregada", ["hito_disponible"])));

    const limpiar = montar() as () => void;
    limpiar();
    await vaciar();

    expect(entorno.setters[0]).not.toHaveBeenCalled();
  });
});
