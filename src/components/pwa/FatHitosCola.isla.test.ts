import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Fat } from "@/lib/supabase/fat";
import { transicionarHito } from "@/lib/estados";
import FatHitosCola from "./FatHitosCola";
import { reiniciarEstadosFicha, suscribirEstadoFicha } from "./estado-ficha";

const entorno = vi.hoisted(() => {
  const celdas: { valor: unknown }[] = [];
  const efectos: Array<() => unknown> = [];
  let indice = 0;
  return {
    celdas,
    efectos,
    abrir: undefined as unknown as (...args: unknown[]) => Promise<unknown>,
    reiniciarIndice: (): void => {
      indice = 0;
    },
    reset: (): void => {
      celdas.length = 0;
      efectos.length = 0;
      indice = 0;
    },
    useState: (inicial: unknown) => {
      const clave = indice++;
      if (celdas[clave] === undefined) {
        celdas[clave] = {
          valor: typeof inicial === "function" ? (inicial as () => unknown)() : inicial,
        };
      }
      const celda = celdas[clave]!;
      const fijar = (valor: unknown): void => {
        celda.valor = typeof valor === "function"
          ? (valor as (anterior: unknown) => unknown)(celda.valor)
          : valor;
      };
      return [celda.valor, fijar] as const;
    },
    useEffect: (efecto: () => unknown): void => {
      efectos.push(efecto);
    },
  };
});

vi.mock("preact/hooks", () => ({
  useState: entorno.useState,
  useEffect: entorno.useEffect,
}));

vi.mock("./sync/abrirStoreCola", () => ({
  abrirStoreCola: (...args: unknown[]) => entorno.abrir(...args),
}));

const ATENCION = "00000000-0156-4000-8000-000000000201";
const CODIGOS = [
  "despacho",
  "salida",
  "recepcion",
  "transporte",
  "llegada",
  "entrega",
  "regreso",
  "en_base",
  "disponible",
];

const fatBase = (hasta: number, estado: Fat["estado"]): Fat => ({
  id: ATENCION,
  numero: 7156,
  estado,
  solicitudEstado: estado,
  motivoSuspension: null,
  pacienteCodigo: "PAC-0156",
  origen: "Origen sintético",
  destino: "Destino sintético",
  programadaPara: null,
  tipoMovil: "Básico",
  hitos: CODIGOS.map((codigo, indice) => ({
    id: codigo,
    codigo,
    orden: indice + 1,
    registrado: indice < hasta ? { id: `h-${codigo}`, ocurridoEn: "2026-10-26T13:00:00.000Z" } : null,
  })),
  documentos: [],
  preparaciones: [],
  requerimientos: [],
});

type Evento = {
  id: string;
  agregadoId: string;
  tipo: string;
  estado: "pendiente" | "en_revision";
  ocurridoEn: string;
  creadoEn: number;
};

const evento = (codigo: string, estado: Evento["estado"] = "pendiente"): Evento => ({
  id: `e-${codigo}`,
  agregadoId: ATENCION,
  tipo: `hito_${codigo}`,
  estado,
  ocurridoEn: "2026-10-26T14:00:00.000Z",
  creadoEn: 1,
});

const drenar = async (): Promise<void> => {
  for (let i = 0; i < 4; i += 1) await new Promise((resolver) => setTimeout(resolver, 0));
};

function propsHitosDe(arbol: unknown): { fat: Fat; estadoCola: string } {
  const vnode = arbol as { props: { children: unknown } };
  const hijos = ([] as unknown[]).concat(vnode.props.children).flat();
  const isla = hijos.find(
    (hijo) =>
      typeof hijo === "object" &&
      hijo !== null &&
      "props" in hijo &&
      "fat" in (hijo as { props: object }).props,
  ) as { props: { fat: Fat; estadoCola: string } };
  return isla.props;
}

const fatDe = (arbol: unknown): Fat => propsHitosDe(arbol).fat;

describe("FatHitosCola entre islas (issue 156)", () => {
  const recarga = vi.fn();
  let oyente: (() => void) | null = null;
  let eventos: Evento[] = [];
  let resumen: { estado: string; faltantes: string[] } = { estado: "en_curso", faltantes: [] };

  beforeEach(() => {
    entorno.reset();
    oyente = null;
    eventos = [];
    reiniciarEstadosFicha();
    vi.stubGlobal("window", { location: { reload: recarga } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(resumen))),
    );
    entorno.abrir = async () => ({
      leerEventos: async () => eventos,
      suscribirse: (fn: () => void) => {
        oyente = fn;
        return () => {
          oyente = null;
        };
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    recarga.mockReset();
    reiniciarEstadosFicha();
  });

  const montar = (fat: Fat) => {
    entorno.reiniciarIndice();
    entorno.efectos.length = 0;
    return FatHitosCola({ fat, usuarioId: "00000000-0156-4000-8000-000000000202", versionManifiesto: "v1" });
  };

  const abrir = async (fat: Fat): Promise<Fat> => {
    montar(fat);
    const limpiar = entorno.efectos[0]?.();
    await drenar();
    void limpiar;
    entorno.reiniciarIndice();
    return fatDe(montar(fat));
  };

  it("habilita regreso al encolar la entrega desde la otra isla, sin recargar", async () => {
    const fat = fatBase(5, "en_curso");
    resumen = {
      estado: "en_curso",
      faltantes: CODIGOS.slice(5).map((codigo) => `hito_${codigo}`).concat(["entrega"]),
    };
    await abrir(fat);
    eventos = [evento("entrega")];
    oyente?.();
    await drenar();
    const efectiva = fatDe(montar(fat));
    const registrados = efectiva.hitos
      .filter((hito) => hito.registrado)
      .map((hito) => ({ codigo: hito.codigo, orden: hito.orden }));

    expect(efectiva.hitos.find((hito) => hito.codigo === "entrega")?.registrado?.pendiente).toBe(true);
    expect(efectiva.estado).toBe("entregada");
    expect(transicionarHito("entregada", registrados, { codigo: "regreso", orden: 7 }).ok).toBe(true);
    expect(recarga).not.toHaveBeenCalled();
  });

  it("publica despachada → en_curso cuando la cola ya tiene la salida", async () => {
    const recibidos: string[] = [];
    suscribirEstadoFicha(ATENCION, (estado) => {
      recibidos.push(estado);
    });
    resumen = {
      estado: "despachada",
      faltantes: CODIGOS.slice(1).map((codigo) => `hito_${codigo}`),
    };
    eventos = [evento("salida")];
    const efectiva = await abrir(fatBase(1, "despachada"));
    expect(efectiva.estado).toBe("en_curso");
    expect(recibidos).toContain("en_curso");
  });

  it("mantiene los hitos bloqueados hasta terminar la conciliación con el servidor", async () => {
    let liberarResumen!: () => void;
    const respuestaPendiente = new Promise<void>((resolver) => { liberarResumen = resolver; });
    vi.mocked(fetch).mockImplementationOnce(async () => {
      await respuestaPendiente;
      return new Response(JSON.stringify(resumen));
    });
    const fat = fatBase(5, "en_curso");

    montar(fat);
    void entorno.efectos[0]?.();
    await drenar();

    entorno.reiniciarIndice();
    expect(propsHitosDe(montar(fat)).estadoCola).toBe("abriendo");

    liberarResumen();
    await drenar();
    entorno.reiniciarIndice();
    expect(propsHitosDe(montar(fat)).estadoCola).toBe("lista");
  });

  it("no reactiva un hito en revisión que el cierre ya muestra persistido", async () => {
    resumen = {
      estado: "despachada",
      faltantes: CODIGOS.slice(1).map((codigo) => `hito_${codigo}`),
    };
    eventos = [evento("salida")];
    await abrir(fatBase(1, "despachada"));
    eventos = [evento("salida", "en_revision")];
    resumen = { estado: "en_curso", faltantes: CODIGOS.slice(2).map((codigo) => `hito_${codigo}`) };
    oyente?.();
    await drenar();
    const efectiva = fatDe(montar(fatBase(1, "despachada")));
    expect(efectiva.hitos.find((hito) => hito.codigo === "salida")?.registrado).toEqual({
      id: "e-salida",
      ocurridoEn: "2026-10-26T14:00:00.000Z",
    });
    expect(efectiva.estado).toBe("en_curso");
    expect(recarga).not.toHaveBeenCalled();
  });

  it("revierte el estado si la revisión no está en el servidor", async () => {
    resumen = {
      estado: "despachada",
      faltantes: CODIGOS.slice(1).map((codigo) => `hito_${codigo}`),
    };
    eventos = [evento("salida")];
    await abrir(fatBase(1, "despachada"));
    eventos = [evento("salida", "en_revision")];
    resumen = { estado: "despachada", faltantes: CODIGOS.slice(1).map((codigo) => `hito_${codigo}`) };
    oyente?.();
    await drenar();
    const efectiva = fatDe(montar(fatBase(1, "despachada")));
    expect(efectiva.hitos.find((hito) => hito.codigo === "salida")?.registrado).toBeNull();
    expect(efectiva.estado).toBe("despachada");
  });
});
