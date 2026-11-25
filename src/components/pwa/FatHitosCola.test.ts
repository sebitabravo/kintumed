import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Fat } from "@/lib/supabase/fat";
import FatHitosCola from "./FatHitosCola";
import type { RegistradorHito } from "./FatHitos";

const entorno = vi.hoisted(() => ({
  efectos: [] as Array<() => unknown>,
  abrir: undefined as unknown as (...args: unknown[]) => Promise<unknown>,
}));

vi.mock("preact/hooks", () => ({
  useState: (valor: unknown) => [valor, vi.fn()],
  useEffect: (efecto: () => unknown) => {
    entorno.efectos.push(efecto);
  },
}));

vi.mock("./sync/abrirStoreCola", () => ({
  abrirStoreCola: (...args: unknown[]) => entorno.abrir(...args),
}));

const ATENCION_ID = "00000000-0025-4000-8000-000000000201";
const CODIGOS = ["despacho", "salida", "recepcion", "transporte", "llegada", "entrega", "regreso", "en_base", "disponible"];

const fat: Fat = {
  id: ATENCION_ID,
  numero: 7072,
  estado: "despachada",
  solicitudEstado: "despachada",
  motivoSuspension: null,
  pacienteCodigo: "PAC-0001",
  origen: "Origen sintético",
  destino: "Destino sintético",
  programadaPara: null,
  tipoMovil: "Básico",
  hitos: CODIGOS.map((codigo, indice) => ({
    id: codigo,
    codigo,
    orden: indice + 1,
    registrado: indice === 0 ? { id: "h0", ocurridoEn: "2026-10-26T13:00:00.000Z" } : null,
  })),
  documentos: [],
  preparaciones: [],
  requerimientos: [],
};

const props = { fat, usuarioId: "00000000-0025-4000-8000-000000000202", versionManifiesto: "v1" };
const vaciar = () => new Promise((resolver) => setTimeout(resolver, 0));
const recarga = vi.fn();

function registradorDe(): RegistradorHito {
  // El árbol es un fragmento: aviso (opcional) y la isla de hitos, que recibe `registrar`.
  const arbol = FatHitosCola(props) as unknown as { props: { children: unknown } };
  const hijos = ([] as unknown[]).concat(arbol.props.children).flat();
  const isla = hijos.find(
    (hijo) => typeof hijo === "object" && hijo !== null && "props" in hijo && (hijo as { props: { registrar?: unknown } }).props.registrar,
  ) as { props: { registrar: RegistradorHito } };
  return isla.props.registrar;
}

const suscribirse = () => () => undefined;

beforeEach(() => {
  entorno.efectos = [];
  vi.stubGlobal("window", { location: { reload: recarga } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  recarga.mockReset();
});

describe("FatHitosCola (KIN-025, RF-38, CU-17)", () => {
  it("encola el hito y lo devuelve como pendiente de sincronizar", async () => {
    const encolar = vi.fn().mockResolvedValue({ evento: { id: "e1", ocurridoEn: "2026-10-26T14:00:00.000Z" } });
    entorno.abrir = async () => ({ encolar });

    const resultado = await registradorDe()({ codigo: "salida", id: "u1", ocurridoEn: "2026-10-26T14:00:00.000Z" });

    expect(encolar).toHaveBeenCalledWith({
      agregado: "atencion",
      agregadoId: ATENCION_ID,
      tipo: "hito_salida",
      datos: { tipoHito: "salida" },
    }, { id: "u1", ahoraMs: Date.parse("2026-10-26T14:00:00.000Z") });
    expect(resultado).toEqual({
      id: "e1",
      tipoHito: "salida",
      ocurridoEn: "2026-10-26T14:00:00.000Z",
      pendiente: true,
    });
  });

  it("usa el endpoint en línea si la cola local no se puede abrir", async () => {
    entorno.abrir = async () => {
      throw new Error("idb bloqueado");
    };
    const solicitar = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, hito: { id: "u1", tipoHito: "salida", ocurridoEn: "t" } }), {
        status: 201,
      }),
    );
    vi.stubGlobal("fetch", solicitar);

    const resultado = await registradorDe()({ codigo: "salida", id: "u1", ocurridoEn: "t" });

    expect(solicitar.mock.calls[0]?.[0]).toBe(`/api/atenciones/${ATENCION_ID}/hitos`);
    expect(resultado).toMatchObject({ tipoHito: "salida" });
    expect(resultado.pendiente).toBeUndefined();
  });

  it("recarga la ficha si el servidor ya tiene hitos que el HTML no muestra", async () => {
    entorno.abrir = async () => ({ leerEventos: async () => [], suscribirse });
    const faltantes = CODIGOS.slice(2).map((codigo) => `hito_${codigo}`);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ estado: "en_curso", faltantes }))));

    FatHitosCola(props);
    await entorno.efectos[0]!();
    await vaciar();

    expect(recarga).toHaveBeenCalledTimes(1);
  });

  it("no recarga cuando el HTML coincide con el servidor", async () => {
    entorno.abrir = async () => ({ leerEventos: async () => [], suscribirse });
    const faltantes = CODIGOS.slice(1).map((codigo) => `hito_${codigo}`);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ estado: "despachada", faltantes }))));

    FatHitosCola(props);
    await entorno.efectos[0]!();
    await vaciar();

    expect(recarga).not.toHaveBeenCalled();
  });
});
