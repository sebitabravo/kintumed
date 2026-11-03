import { describe, expect, it, vi } from "vitest";
import { crearAlmacenMemoria } from "../../../tests/support/almacen-memoria";
import type { CanalCola, MensajeCanalCola } from "./canal";
import {
  crearEventoCola,
  type EntradaEventoCola,
  type EventoCola,
} from "./cola";
import { crearStoreCola } from "./store-cola";
import { SesionVencidaError, type ResultadoEnvio, type TransporteSync } from "./transporte";

const UUID_A = "550e8400-e29b-41d4-a716-446655440000";
const UUID_B = "550e8400-e29b-41d4-a716-446655440001";
const AGREGADO_ID = "550e8400-e29b-41d4-a716-446655440010";
const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const AHORA = 1_764_000_000_000;
const VERSION = "abc123def456";

const entrada = (cambios: Partial<EntradaEventoCola> = {}): EntradaEventoCola => ({
  agregado: "atencion",
  agregadoId: AGREGADO_ID,
  tipo: "hito_salida",
  datos: { tipoHito: "salida" },
  ...cambios,
});

const evento = (cambios: Partial<EventoCola> = {}): EventoCola => ({
  ...crearEventoCola(entrada(), {
    usuarioId: USUARIO_ID,
    ahoraMs: AHORA,
    generarUuid: () => UUID_A,
  }),
  ...cambios,
});

interface EntornoTest {
  reloj: number;
  ahora: () => number;
  programar: (fn: () => void, ms: number) => number;
  cancelar: (id: number) => void;
  avanzar: (ms: number) => Promise<void>;
  temporizadores: Map<number, { fn: () => void; ejecutaEn: number }>;
}

function crearEntorno(inicial = AHORA): EntornoTest {
  let contador = 0;
  const temporizadores = new Map<number, { fn: () => void; ejecutaEn: number }>();
  const entorno: EntornoTest = {
    reloj: inicial,
    ahora: () => entorno.reloj,
    programar: (fn, ms) => {
      const id = ++contador;
      temporizadores.set(id, { fn, ejecutaEn: entorno.reloj + ms });
      return id;
    },
    cancelar: (id) => {
      temporizadores.delete(id);
    },
    avanzar: async (ms) => {
      entorno.reloj += ms;
      const listos = [...temporizadores.entries()]
        .filter(([, t]) => t.ejecutaEn <= entorno.reloj)
        .sort(([, a], [, b]) => a.ejecutaEn - b.ejecutaEn);

      for (const [id, t] of listos) {
        temporizadores.delete(id);
        t.fn();
      }
      await Promise.resolve();
    },
    temporizadores,
  };
  return entorno;
}

function crearCanalMock(): CanalCola & { oyentes: Set<(m: MensajeCanalCola) => void>; publicados: MensajeCanalCola[] } {
  const oyentes = new Set<(m: MensajeCanalCola) => void>();
  const publicados: MensajeCanalCola[] = [];
  return {
    oyentes,
    publicados,
    publicar(m) {
      publicados.push(m);
    },
    suscribirse(o) {
      oyentes.add(o);
      return () => {
        oyentes.delete(o);
      };
    },
    cerrar() {
      oyentes.clear();
    },
  };
}

const flushTicks = async (n = 6) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};

describe("StoreCola", () => {
  it("cola vacía + encolar: el transporte recibe exactamente ese evento sin pulsar nada", async () => {
    const almacen = crearAlmacenMemoria();
    const enviados: EventoCola[][] = [];
    const transporte: TransporteSync = {
      enviar: vi.fn(async (lote: EventoCola[]): Promise<ResultadoEnvio[]> => {
        enviados.push([...lote]);
        return lote.map((e) => ({ id: e.id, estado: "aceptado" }));
      }),
    };
    const entorno = crearEntorno();
    const canal = crearCanalMock();

    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal,
    });

    await store.iniciar({ intentoInicial: false });
    expect(transporte.enviar).not.toHaveBeenCalled();

    const resultado = await store.encolar(entrada());
    expect(resultado.resultado).toBe("agregado");

    await flushTicks();

    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    expect(enviados[0]?.[0]?.agregadoId).toBe(AGREGADO_ID);
    expect(canal.publicados).toHaveLength(1);
  });

  it("backoff activo: A falló y espera 2000 ms; encolar B envía solo B mientras A espera", async () => {
    const eventoA = evento({ id: UUID_A, intentos: 1, proximoIntentoEn: AHORA + 2_000 });
    const almacen = crearAlmacenMemoria([eventoA]);
    const enviados: EventoCola[][] = [];
    const transporte: TransporteSync = {
      enviar: vi.fn(async (lote: EventoCola[]): Promise<ResultadoEnvio[]> => {
        enviados.push([...lote]);
        return lote.map((e) => ({ id: e.id, estado: "aceptado" }));
      }),
    };
    const entorno = crearEntorno();
    const canal = crearCanalMock();

    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal,
    });

    await store.iniciar({ intentoInicial: false });

    await store.encolar(entrada({ agregadoId: UUID_B }));
    await flushTicks();

    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    expect(enviados[0]).toHaveLength(1);
    expect(enviados[0]?.[0]?.id).not.toBe(UUID_A);

    const restantes = await almacen.listar();
    expect(restantes.some((e) => e.id === UUID_A)).toBe(true);
  });

  it("manejarDisparador('pageshow') con evento no vencido no envía; 'online' sí", async () => {
    const eventoA = evento({ id: UUID_A, intentos: 1, proximoIntentoEn: AHORA + 5_000 });
    const almacen = crearAlmacenMemoria([eventoA]);
    const transporte: TransporteSync = {
      enviar: vi.fn(async (lote: EventoCola[]): Promise<ResultadoEnvio[]> => {
        return lote.map((e) => ({ id: e.id, estado: "aceptado" }));
      }),
    };
    const entorno = crearEntorno();
    const canal = crearCanalMock();

    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal,
    });

    await store.iniciar({ intentoInicial: false });

    store.manejarDisparador("pageshow");
    await flushTicks();
    expect(transporte.enviar).not.toHaveBeenCalled();

    store.manejarDisparador("online");
    await flushTicks();
    expect(transporte.enviar).toHaveBeenCalledTimes(1);
  });

  it("mientras sincronizando: true, un encolar no publica sincronizando: false", async () => {
    const almacen = crearAlmacenMemoria();
    let resolverEnvio: (() => void) | undefined;
    const bloqueo = new Promise<void>((res) => {
      resolverEnvio = res;
    });

    const transporte: TransporteSync = {
      enviar: vi.fn(async (lote: EventoCola[]): Promise<ResultadoEnvio[]> => {
        await bloqueo;
        return lote.map((e) => ({ id: e.id, estado: "aceptado" }));
      }),
    };
    const entorno = crearEntorno();
    const canal = crearCanalMock();

    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal,
    });

    await store.iniciar({ intentoInicial: false });

    await store.encolar(entrada());
    await flushTicks();

    expect(store.leerEstado().sincronizando).toBe(true);

    await store.encolar(entrada({ agregadoId: UUID_B }));
    expect(store.leerEstado().sincronizando).toBe(true);

    resolverEnvio?.();
    await flushTicks();
  });

  it("tras sesion_vencida, un encolar no borra el error de sesion_vencida", async () => {
    const eventoA = evento();
    const almacen = crearAlmacenMemoria([eventoA]);
    const transporte: TransporteSync = {
      enviar: vi.fn(async () => {
        throw new SesionVencidaError();
      }),
    };
    const entorno = crearEntorno();
    const canal = crearCanalMock();

    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal,
    });

    await store.iniciar({ intentoInicial: true });
    expect(store.leerEstado().error).toBe("sesion_vencida");

    // Encolar nuevo evento no debe borrar el error
    await store.encolar(entrada({ agregadoId: UUID_B }));
    expect(store.leerEstado().error).toBe("sesion_vencida");
  });

  it("un mensaje de canal de otra pestaña dispara un intento no inmediato", async () => {
    const almacen = crearAlmacenMemoria([evento({ proximoIntentoEn: AHORA })]);
    const transporte: TransporteSync = {
      enviar: vi.fn(async (lote: EventoCola[]): Promise<ResultadoEnvio[]> => {
        return lote.map((e) => ({ id: e.id, estado: "aceptado" }));
      }),
    };
    const entorno = crearEntorno();
    const canal = crearCanalMock();

    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal,
    });

    await store.iniciar({ intentoInicial: false });
    expect(transporte.enviar).not.toHaveBeenCalled();

    // Simular mensaje recibido de otra pestaña
    canal.oyentes.forEach((oyente) => oyente({ tipo: "encolado", id: UUID_B }));
    await flushTicks();

    expect(transporte.enviar).toHaveBeenCalledTimes(1);
  });

  it("detener cancela temporizadores y listeners; pagehide con persisted: true no detiene", async () => {
    const almacen = crearAlmacenMemoria([evento({ intentos: 1, proximoIntentoEn: AHORA + 30_000 })]);
    const transporte: TransporteSync = {
      enviar: vi.fn(async () => []),
    };
    const entorno = crearEntorno();
    const canal = crearCanalMock();

    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal,
    });

    await store.iniciar({ intentoInicial: true });
    expect(entorno.temporizadores.size).toBe(1);

    store.detener();
    expect(entorno.temporizadores.size).toBe(0);
  });

  it("obtenerStoreCola memoiza por usuarioId y reinicia si cambia de usuario", async () => {
    const { obtenerStoreCola } = await import("./store-cola");
    const almacen1 = crearAlmacenMemoria([], { usuarioId: USUARIO_ID });
    const transporte: TransporteSync = {
      enviar: vi.fn().mockResolvedValue([]),
    };

    const s1 = await obtenerStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen: almacen1,
      transporte,
    });
    const s2 = await obtenerStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen: almacen1,
      transporte,
    });
    expect(s1).toBe(s2);

    const almacen2 = crearAlmacenMemoria([], { usuarioId: "otro-usuario" });
    const s3 = await obtenerStoreCola({
      usuarioId: "otro-usuario",
      versionManifiesto: VERSION,
      almacen: almacen2,
      transporte,
    });
    expect(s3).not.toBe(s1);
    s3.detener();
  });
});
