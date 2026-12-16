import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearEventoCola, type EventoCola } from "../cola";
import { BLOQUEO_APERTURA_MS, MAX_LOTE_SYNC } from "../constantes";
import { crearSincronizador } from "../sincronizador";
import type { ResultadoEnvio } from "../transporte";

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

  it("RNF-13: almacena 500 eventos íntegros y los sincroniza en orden por lotes", async () => {
    const now = Date.UTC(2026, 0, 1);
    const count = 500;
    const userId = "00000000-0000-4000-8000-000000000001";
    const events = Array.from({ length: count }, (_, index) => crearEventoCola({
      agregado: "atencion",
      agregadoId: "00000000-0000-4000-8000-000000000002",
      tipo: "hito_salida",
      datos: { tipoHito: "salida" },
    }, {
      usuarioId: userId,
      ahoraMs: now - count + index,
      generarUuid: () => `10000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    }));

    // Vitest corre en Node sin IndexedDB. Solo se simula idb; el adaptador y el sincronizador son reales.
    const rows = new Map<string, EventoCola>();
    const metadatos = new Map<string, string>();
    const store = {
      async get(id: string) { return structuredClone(rows.get(id)); },
      async put(event: EventoCola) { rows.set(event.id, structuredClone(event)); },
      async delete(id: string) { rows.delete(id); },
    };
    abrirDB.mockResolvedValueOnce({
      ...crearBdFalsa(),
      get: async (_store: string, key: string) => metadatos.get(key),
      transaction: () => ({ objectStore: (nombre: string) => nombre === "meta" ? {
        get: async (key: string) => metadatos.get(key),
        put: async (value: string, key: string) => metadatos.set(key, value),
      } : store, done: Promise.resolve() }),
      async getAllFromIndex(_store: string, _index: string, owner: string) {
        // En un índice con la misma clave de usuario, IndexedDB devuelve las filas por clave primaria.
        return Array.from(rows.keys()).sort().flatMap((id) => {
          const row = rows.get(id);
          return row?.usuarioId === owner ? [structuredClone(row)] : [];
        });
      },
    });
    const { crearAlmacenIdb } = await import("./almacen-idb");
    const almacen = await crearAlmacenIdb({ usuarioId: userId, versionManifiesto: "v1" });
    const send = vi.fn(async (batch: readonly EventoCola[]): Promise<ResultadoEnvio[]> =>
      batch.map(({ id }) => ({ id, estado: "aceptado" })),
    );
    vi.useFakeTimers({ now });
    const sync = crearSincronizador({ almacen, transporte: { enviar: send } });

    try {
      // Insertar al revés distingue el orden de lectura del orden de encolado.
      for (const event of [...events].reverse()) {
        expect((await almacen.encolar(event)).resultado).toBe("agregado");
      }
      expect(rows.size).toBe(count);
      expect(await almacen.listar()).toStrictEqual(events);

      await sync.intentar();
      await vi.runAllTimersAsync();

      const batches = send.mock.calls.map(([batch]) => batch);
      expect(await almacen.leerAcuses?.([events[499]!.id, "desconocido"])).toEqual(new Set([events[499]!.id]));
      const expectedSizes = Array.from({ length: Math.ceil(count / MAX_LOTE_SYNC) }, (_, index) =>
        Math.min(MAX_LOTE_SYNC, count - index * MAX_LOTE_SYNC),
      );
      expect(batches.map((batch) => batch.length)).toEqual(expectedSizes);
      expect(batches.flat()).toStrictEqual(events);
      expect(await almacen.listar()).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      sync.detener();
      rows.clear();
    }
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

  it("envuelve fallos de leerAcuses en ErrorAlmacen con código operacion_fallida", async () => {
    const bdFalla = {
      ...crearBdFalsa(),
      get: vi.fn().mockRejectedValue(new Error("idb read error")),
    };
    const { ErrorAlmacen } = await import("../almacen");
    const { crearAlmacenIdb } = await import("./almacen-idb");
    abrirDB.mockResolvedValueOnce(bdFalla);
    const almacen = await crearAlmacenIdb({ usuarioId: "PAC-0001", versionManifiesto: "v1" });

    const error = await almacen.leerAcuses?.(["id-1"]).catch((causa: unknown) => causa);
    expect(error).toBeInstanceOf(ErrorAlmacen);
    expect(error).toMatchObject({ codigo: "operacion_fallida" });
  });
});
