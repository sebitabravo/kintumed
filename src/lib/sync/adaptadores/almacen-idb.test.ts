import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BLOQUEO_APERTURA_MS } from "../constantes";

interface CallbacksAbrirDb {
  blocked?: () => void;
  blocking?: () => void;
  terminated?: () => void;
}

const { abrirDB, bd } = vi.hoisted(() => {
  const bd = {
    put: vi.fn().mockResolvedValue(undefined),
    getAllFromIndex: vi.fn().mockResolvedValue([]),
    addEventListener: vi.fn(),
  };
  return {
    abrirDB: vi.fn(),
    bd,
  };
});

vi.mock("idb", () => ({ openDB: abrirDB }));

function crearBdFalsa() {
  return {
    put: vi.fn().mockResolvedValue(undefined),
    getAllFromIndex: vi.fn().mockResolvedValue([]),
    close: vi.fn(),
    addEventListener: vi.fn(),
  };
}

function callbacksApertura(indice = 0): CallbacksAbrirDb {
  const llamada = abrirDB.mock.calls[indice];
  if (!llamada) throw new Error("Expected IndexedDB open call");
  return llamada[2] as CallbacksAbrirDb;
}

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  abrirDB.mockReset();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("crearAlmacenIdb", () => {
  it("rechaza la creación sin un usuario propietario", async () => {
    const { ErrorAlmacen } = await import("../almacen");
    const { crearAlmacenIdb } = await import("./almacen-idb");
    abrirDB.mockResolvedValueOnce(bd);

    // @ts-expect-error The ownerless legacy call must remain rejected.
    const error = await crearAlmacenIdb("").catch((causa: unknown) => causa);

    expect(error).toBeInstanceOf(ErrorAlmacen);
    expect(error).toMatchObject({ codigo: "usuario_invalido" });
    expect(abrirDB).not.toHaveBeenCalled();
    expect(bd.put).not.toHaveBeenCalled();
  });

  it("reabre la conexión tras terminación", async () => {
    const bdA = crearBdFalsa();
    const bdB = crearBdFalsa();
    const { crearAlmacenIdb } = await import("./almacen-idb");
    abrirDB.mockResolvedValueOnce(bdA).mockResolvedValueOnce(bdB);
    const almacen = await crearAlmacenIdb({ usuarioId: "PAC-0001", versionManifiesto: "v1" });

    await almacen.listar();
    callbacksApertura().terminated?.();
    await almacen.listar();

    expect(abrirDB).toHaveBeenCalledTimes(2);
    expect(bdA.getAllFromIndex).toHaveBeenCalledTimes(1);
    expect(bdB.put).toHaveBeenCalledTimes(1);
    expect(bdB.getAllFromIndex).toHaveBeenCalledTimes(1);
  });

  it("rechaza con apertura_bloqueada si la actualización queda bloqueada", async () => {
    vi.useFakeTimers();
    const { crearAlmacenIdb } = await import("./almacen-idb");
    abrirDB.mockImplementation((...argumentos: unknown[]) => {
      const callbacks = argumentos[2] as CallbacksAbrirDb;
      callbacks.blocked?.();
      return new Promise(() => {});
    });

    const apertura = crearAlmacenIdb({ usuarioId: "PAC-0001", versionManifiesto: "v1" });
    const resultado = apertura.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(BLOQUEO_APERTURA_MS);
    const error = await Promise.race([resultado, Promise.resolve(null)]);

    expect(error).toMatchObject({ codigo: "apertura_bloqueada" });
  });

  it("cierra la conexión propia cuando otra pestaña necesita actualizar", async () => {
    const bdA = crearBdFalsa();
    const bdB = crearBdFalsa();
    const { crearAlmacenIdb } = await import("./almacen-idb");
    abrirDB.mockResolvedValueOnce(bdA).mockResolvedValueOnce(bdB);
    const almacen = await crearAlmacenIdb({ usuarioId: "PAC-0001", versionManifiesto: "v1" });

    callbacksApertura().blocking?.();
    await almacen.listar();

    expect(bdA.close).toHaveBeenCalledTimes(1);
    expect(abrirDB).toHaveBeenCalledTimes(2);
    expect(bdB.getAllFromIndex).toHaveBeenCalledTimes(1);
  });
});
