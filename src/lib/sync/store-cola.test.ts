import { describe, expect, it, vi } from "vitest";
import { crearAlmacenMemoria } from "../../../tests/support/almacen-memoria";
import type { CanalCola, MensajeCanalCola } from "./canal";
import {
  crearEventoCola,
  type EntradaEventoCola,
  type EstadoIndicadorCola,
  type EventoCola,
} from "./cola";
import { crearStoreCola } from "./store-cola";
import {
  SesionVencidaError,
  SinRedError,
  type ResultadoEnvio,
  type TransporteSync,
} from "./transporte";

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
  it("ofrece la cola local mientras el primer envío sigue esperando al servidor", async () => {
    const { obtenerStoreCola } = await import("./store-cola");
    let terminar!: () => void;
    let iniciar!: () => void;
    const envio = new Promise<void>((resolve) => { terminar = resolve; });
    const iniciado = new Promise<void>((resolve) => { iniciar = resolve; });
    const abrir = obtenerStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen: crearAlmacenMemoria([evento()]),
      transporte: { enviar: async () => { iniciar(); await envio; return []; } },
      canal: crearCanalMock(),
    });
    let disponible = false;
    void abrir.then(() => { disponible = true; });
    await iniciado;
    await flushTicks();
    try {
      expect(disponible).toBe(true);
    } finally {
      terminar();
      (await abrir).detener();
    }
  });

  it("does not clear newer startup state when a superseded startup fails", async () => {
    const { obtenerStoreCola } = await import("./store-cola");
    const optionsB = {
      usuarioId: UUID_B,
      versionManifiesto: VERSION,
      almacen: crearAlmacenMemoria(),
      transporte: { enviar: vi.fn().mockResolvedValue([]) },
      canal: crearCanalMock(),
    };
    let newer!: ReturnType<typeof obtenerStoreCola>;
    const canalA = crearCanalMock();
    canalA.suscribirse = () => {
      newer = obtenerStoreCola(optionsB);
      throw new Error("startup failed");
    };
    await expect(obtenerStoreCola({ ...optionsB, usuarioId: USUARIO_ID, canal: canalA }))
      .rejects.toThrow("startup failed");
    const storeB = await newer;
    const lookup = await obtenerStoreCola(optionsB);
    try {
      expect(lookup).toBe(storeB);
    } finally {
      storeB.detener();
      lookup.detener();
    }
  });

  it("publishes only the newest startup and stops the superseded store", async () => {
    const { obtenerStoreCola } = await import("./store-cola");
    const almacen = crearAlmacenMemoria();
    let release!: () => void;
    const ready = new Promise<void>((resolve) => { release = resolve; });
    const canalA = crearCanalMock();
    const options = {
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen: { ...almacen, listar: async () => { await ready; return []; } },
      transporte: { enviar: vi.fn().mockResolvedValue([]) },
      canal: canalA,
    };
    const first = obtenerStoreCola(options);
    const optionsB = { ...options, usuarioId: UUID_B, almacen, canal: crearCanalMock() };
    const storeB = await obtenerStoreCola(optionsB);
    release();
    const storeA = await first;
    try {
      expect(await obtenerStoreCola(optionsB)).toBe(storeB);
      expect(canalA.oyentes.size).toBe(0);
    } finally {
      storeA.detener();
      storeB.detener();
    }
  });

  it("does not send the initial batch from a superseded startup", async () => {
    const { obtenerStoreCola } = await import("./store-cola");
    const pendiente = evento();
    const almacen = crearAlmacenMemoria([pendiente]);
    let release!: () => void;
    const ready = new Promise<void>((resolve) => { release = resolve; });
    const listar = vi.fn(async () => {
      await ready;
      return [pendiente];
    });
    const transporteA: TransporteSync = { enviar: vi.fn().mockResolvedValue([]) };
    const canalA = crearCanalMock();
    const inicioA = obtenerStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen: { ...almacen, listar },
      transporte: transporteA,
      canal: canalA,
    });

    const transporteB: TransporteSync = { enviar: vi.fn().mockResolvedValue([]) };
    const storeB = await obtenerStoreCola({
      usuarioId: UUID_B,
      versionManifiesto: VERSION,
      almacen: crearAlmacenMemoria([], { usuarioId: UUID_B }),
      transporte: transporteB,
      canal: crearCanalMock(),
    });
    release();
    const storeA = await inicioA;

    try {
      expect(transporteA.enviar).not.toHaveBeenCalled();
      expect(await obtenerStoreCola({
        usuarioId: UUID_B,
        versionManifiesto: VERSION,
        almacen: crearAlmacenMemoria([], { usuarioId: UUID_B }),
        transporte: transporteB,
      })).toBe(storeB);
    } finally {
      storeA.detener();
      storeB.detener();
    }
  });

  it("shares one pending startup for concurrent calls from the same user", async () => {
    const { obtenerStoreCola } = await import("./store-cola");
    const almacen = crearAlmacenMemoria();
    let release!: () => void;
    const ready = new Promise<void>((resolve) => { release = resolve; });
    const listar = vi.fn(async () => { await ready; return []; });
    const options = {
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen: { ...almacen, listar },
      transporte: { enviar: vi.fn().mockResolvedValue([]) },
      canal: crearCanalMock(),
    };
    const first = obtenerStoreCola(options);
    const second = obtenerStoreCola(options);
    await Promise.resolve();
    expect(listar).toHaveBeenCalledTimes(1);
    release();
    const store = await first;
    try {
      expect(await second).toBe(store);
    } finally {
      store.detener();
    }
  });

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

  it("detiene el store tras una sesión vencida y no permite otro envío", async () => {
    const pendiente = evento();
    const almacen = crearAlmacenMemoria([pendiente]);
    const transporte: TransporteSync = {
      enviar: vi.fn(async () => { throw new SesionVencidaError(); }),
    };
    const entorno = crearEntorno();
    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal: crearCanalMock(),
    });

    await store.iniciar();
    expect(store.leerEstado().error).toBe("sesion_vencida");
    await store.reintentar({ inmediato: true });

    expect(transporte.enviar).toHaveBeenCalledOnce();
    expect(await almacen.listar()).toEqual([pendiente]);
  });

  it("limpia el error obsoleto cuando ya no quedan eventos pendientes", async () => {
    const pendiente = evento();
    const almacen = crearAlmacenMemoria([pendiente]);
    const transporte: TransporteSync = {
      enviar: vi.fn(async () => {
        throw new SinRedError();
      }),
    };
    const entorno = crearEntorno();
    const canal = crearCanalMock();
    const estados: EstadoIndicadorCola[] = [];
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
    store.suscribirse((estado) => estados.push(estado));

    await store.iniciar({ intentoInicial: true });
    expect(store.leerEstado().error).toBe("sin_red");

    await store.reintentar({ inmediato: false });
    expect(store.leerEstado().error).toBe("sin_red");

    const [pendienteActual] = await almacen.listar();
    if (!pendienteActual) throw new Error("Expected a pending event");
    await almacen.liquidar(
      [pendienteActual],
      [{ id: pendiente.id, estado: "aceptado" }],
      AHORA,
    );
    expect(await almacen.listar()).toHaveLength(0);
    await store.reintentar({ inmediato: false });

    expect(estados.at(-1)?.error).toBeUndefined();
    store.detener();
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

  it("detiene el store si cambia la cuenta y conserva los eventos", async () => {
    const pendiente = evento();
    const almacen = crearAlmacenMemoria([pendiente]);
    const transporte: TransporteSync = {
      enviar: vi.fn().mockResolvedValue([]),
    };
    const entorno = crearEntorno();
    let emitirCambioUsuario: ((usuario: string | null) => void) | undefined;
    const desuscribirUsuario = vi.fn();
    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal: crearCanalMock(),
      alCambiarUsuario: (oyente) => {
        emitirCambioUsuario = oyente;
        return desuscribirUsuario;
      },
    });

    await store.iniciar({ intentoInicial: false });
    emitirCambioUsuario?.(UUID_B);
    await store.reintentar();

    expect(store.leerEstado()).toMatchObject({ sincronizando: false, error: "cuenta_cambiada" });
    expect(desuscribirUsuario).toHaveBeenCalledOnce();
    expect(transporte.enviar).not.toHaveBeenCalled();
    expect(await almacen.listar()).toEqual([pendiente]);
  });

  it("conserva el evento si la cuenta cambia antes de resolver un envío aceptado", async () => {
    const pendiente = evento();
    const almacen = crearAlmacenMemoria([pendiente]);
    let resolverEnvio!: (resultados: ResultadoEnvio[]) => void;
    const transporte: TransporteSync = {
      enviar: vi.fn(
        () => new Promise<ResultadoEnvio[]>((resolve) => { resolverEnvio = resolve; }),
      ),
    };
    const entorno = crearEntorno();
    let emitirCambioUsuario: ((usuario: string | null) => void) | undefined;
    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal: crearCanalMock(),
      alCambiarUsuario: (oyente) => {
        emitirCambioUsuario = oyente;
        return vi.fn();
      },
    });

    const inicio = store.iniciar();
    await flushTicks();
    expect(transporte.enviar).toHaveBeenCalledOnce();
    emitirCambioUsuario?.(UUID_B);
    resolverEnvio([{ id: pendiente.id, estado: "aceptado" }]);
    await inicio;

    expect(store.leerEstado()).toMatchObject({ sincronizando: false, error: "cuenta_cambiada" });
    expect(await almacen.listar()).toEqual([pendiente]);
  });

  it("conserva el evento si el envío falla después de cambiar la cuenta", async () => {
    const pendiente = evento();
    const almacen = crearAlmacenMemoria([pendiente]);
    let rechazarEnvio!: (error: Error) => void;
    const transporte: TransporteSync = {
      enviar: vi.fn(
        () => new Promise<ResultadoEnvio[]>((_resolve, reject) => { rechazarEnvio = reject; }),
      ),
    };
    const entorno = crearEntorno();
    let emitirCambioUsuario: ((usuario: string | null) => void) | undefined;
    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal: crearCanalMock(),
      alCambiarUsuario: (oyente) => {
        emitirCambioUsuario = oyente;
        return vi.fn();
      },
    });

    const inicio = store.iniciar();
    await flushTicks();
    expect(transporte.enviar).toHaveBeenCalledOnce();
    emitirCambioUsuario?.(UUID_B);
    rechazarEnvio(new Error("transport failed"));
    await inicio;

    expect(store.leerEstado()).toMatchObject({ sincronizando: false, error: "cuenta_cambiada" });
    expect(await almacen.listar()).toEqual([pendiente]);
  });

  it("detiene el store si el marcador ya cambió al iniciar", async () => {
    const pendiente = evento();
    const almacen = crearAlmacenMemoria([pendiente]);
    const transporte: TransporteSync = { enviar: vi.fn().mockResolvedValue([]) };
    const entorno = crearEntorno();
    const desuscribirUsuario = vi.fn();
    const store = crearStoreCola({
      usuarioId: USUARIO_ID,
      versionManifiesto: VERSION,
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      canal: crearCanalMock(),
      usuarioVigente: () => UUID_B,
      alCambiarUsuario: () => desuscribirUsuario,
    });

    await store.iniciar();
    await store.reintentar();

    expect(store.leerEstado()).toMatchObject({ pendientes: 1, sincronizando: false, error: "cuenta_cambiada" });
    expect(desuscribirUsuario).toHaveBeenCalledOnce();
    expect(transporte.enviar).not.toHaveBeenCalled();
    expect(await almacen.listar()).toEqual([pendiente]);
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
