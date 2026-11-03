import { describe, expect, it, vi } from "vitest";
import { crearAlmacenMemoria } from "../../../tests/support/almacen-memoria";
import {
  crearEventoCola,
  type EstadoIndicadorCola,
  type EventoCola,
} from "./cola";
import { crearSincronizador } from "./sincronizador";
import {
  SesionVencidaError,
  SinRedError,
  type ResultadoEnvio,
  type TransporteSync,
} from "./transporte";

const AHORA = 1_764_000_000_000;
const AGREGADO_ID = "550e8400-e29b-41d4-a716-446655440010";
const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const VERSION = "abc123def456";

const uuid = (indice: number): string =>
  `550e8400-e29b-41d4-a716-44665544${String(indice).padStart(4, "0")}`;

const evento = (
  indiceOCambios: number | Partial<EventoCola> = 0,
  cambiosExtra: Partial<EventoCola> = {},
): EventoCola => {
  const indice = typeof indiceOCambios === "number" ? indiceOCambios : 0;
  const cambios = typeof indiceOCambios === "object" ? indiceOCambios : cambiosExtra;
  return {
    ...crearEventoCola(
      {
        agregado: "atencion",
        agregadoId: AGREGADO_ID,
        tipo: "hito_salida",
        datos: { tipoHito: "salida" },
      },
      {
        usuarioId: USUARIO_ID,
        ahoraMs: AHORA,
        versionManifiesto: VERSION,
        generarUuid: () => uuid(indice),
      },
    ),
    ...(indice > 0 ? { ocurridoEn: new Date(AHORA + indice * 1_000).toISOString() } : {}),
    ...cambios,
  };
};

interface Entorno {
  ahora: () => number;
  avanzar: (ms: number) => void;
  programar: (fn: () => void, ms: number) => number;
  cancelar: (id: number) => void;
  programados: Map<number, { fn: () => void; ms: number; en: number }>;
}

function crearEntorno(): Entorno {
  let ahora = AHORA;
  let siguiente = 0;
  const programados = new Map<number, { fn: () => void; ms: number; en: number }>();
  return {
    ahora: () => ahora,
    avanzar: (ms) => {
      ahora += ms;
    },
    programar: (fn, ms) => {
      const id = ++siguiente;
      programados.set(id, { fn, ms, en: ahora + ms });
      return id;
    },
    cancelar: (id) => {
      programados.delete(id);
    },
    programados,
  };
}

function crearTransporte(
  enviar: (eventos: readonly EventoCola[]) => Promise<readonly ResultadoEnvio[]>,
): TransporteSync & { enviar: ReturnType<typeof vi.fn> } {
  return { enviar: vi.fn(enviar) };
}

const aceptarTodo = async (eventos: readonly EventoCola[]): Promise<ResultadoEnvio[]> =>
  eventos.map((evento) => ({ id: evento.id, estado: "aceptado" }));

describe("crearSincronizador", () => {
  it("envía el lote pendiente y elimina lo aceptado", async () => {
    const almacen = crearAlmacenMemoria([evento(0), evento(1)]);
    const transporte = crearTransporte(aceptarTodo);
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
    });

    await sincronizador.intentar();

    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    expect(transporte.enviar.mock.calls[0]?.[0]).toHaveLength(2);
    expect(await almacen.listar()).toEqual([]);
    expect(entorno.programados.size).toBe(0);
  });

  it("conserva el evento si falla la red y reprograma con espera exponencial", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const transporte = crearTransporte(async () => {
      throw new SinRedError();
    });
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
    });

    await sincronizador.intentar();

    const [guardado] = await almacen.listar();
    expect(guardado?.intentos).toBe(1);
    expect(guardado?.proximoIntentoEn).toBe(AHORA + 2_000);
    expect([...entorno.programados.values()].map((timer) => timer.ms)).toEqual([2_000]);

    entorno.avanzar(2_000);
    await sincronizador.intentar();
    const [segundo] = await almacen.listar();
    expect(segundo?.intentos).toBe(2);
    expect(segundo?.proximoIntentoEn).toBe(AHORA + 6_000);
  });

  it("no envía antes de la espera, salvo cuando el reintento es inmediato", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const transporte = crearTransporte(async () => {
      throw new SinRedError();
    });
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
    });

    await sincronizador.intentar();
    await sincronizador.intentar();
    expect(transporte.enviar).toHaveBeenCalledTimes(1);

    transporte.enviar.mockImplementationOnce(aceptarTodo);
    await sincronizador.intentar({ inmediato: true });

    expect(transporte.enviar).toHaveBeenCalledTimes(2);
    expect(await almacen.listar()).toEqual([]);
  });

  it("no pierde el evento si se pierde la respuesta y lo reenvía con el mismo UUID", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const idsEnviados: string[] = [];
    const transporte = crearTransporte(async (lote) => {
      idsEnviados.push(...lote.map((item) => item.id));
      if (idsEnviados.length === 1) throw new SinRedError();
      return lote.map((item) => ({ id: item.id, estado: "duplicado" }));
    });
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
    });

    await sincronizador.intentar();
    expect(await almacen.listar()).toHaveLength(1);

    await sincronizador.intentar({ inmediato: true });

    expect(idsEnviados).toEqual([uuid(0), uuid(0)]);
    expect(await almacen.listar()).toEqual([]);
  });

  it("con sesión vencida retiene la cola, no incrementa intentos y no programa reintento", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const transporte = crearTransporte(async () => {
      throw new SesionVencidaError();
    });
    const entorno = crearEntorno();
    const estados: EstadoIndicadorCola[] = [];
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      alCambiar: (estado) => estados.push(estado),
    });

    await sincronizador.intentar();

    const [guardado] = await almacen.listar();
    expect(guardado?.intentos).toBe(0);
    expect(guardado?.proximoIntentoEn).toBe(AHORA);
    expect(entorno.programados.size).toBe(0);
    expect(estados.at(-1)).toMatchObject({ pendientes: 1, error: "sesion_vencida" });
  });

  it("hace una sola llamada cuando dos intentos se solapan", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    let resolver: (() => void) | undefined;
    let marcarInicio: (() => void) | undefined;
    const inicio = new Promise<void>((resolve) => {
      marcarInicio = resolve;
    });
    const transporte = crearTransporte(
      async () =>
        new Promise<ResultadoEnvio[]>((resolve) => {
          marcarInicio?.();
          resolver = () => resolve([{ id: uuid(0), estado: "aceptado" }]);
        }),
    );
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
    });

    const primero = sincronizador.intentar();
    const segundo = sincronizador.intentar();
    await inicio;
    expect(transporte.enviar).toHaveBeenCalledTimes(1);

    resolver?.();
    await Promise.all([primero, segundo]);
    expect(transporte.enviar).toHaveBeenCalledTimes(1);
  });

  it("no reenvía eventos en revisión", async () => {
    const almacen = crearAlmacenMemoria([evento(0, { estado: "en_revision" })]);
    const transporte = crearTransporte(aceptarTodo);
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
    });

    await sincronizador.intentar();

    expect(transporte.enviar).not.toHaveBeenCalled();
  });

  it("envía en orden de ocurrencia y corta en 50 eventos por lote", async () => {
    const eventos = Array.from({ length: 60 }, (_, indice) => evento(indice));
    const almacen = crearAlmacenMemoria(eventos.reverse());
    const transporte = crearTransporte(aceptarTodo);
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
    });

    await sincronizador.intentar();

    const primerLote = transporte.enviar.mock.calls[0]?.[0] as EventoCola[];
    expect(primerLote).toHaveLength(50);
    expect(primerLote[0]?.id).toBe(uuid(0));
    expect(primerLote.at(-1)?.id).toBe(uuid(49));
    expect([...entorno.programados.values()].map((timer) => timer.ms)).toEqual([0]);
  });

  it("aplica el backoff a los eventos sin resultado en vez de reintentarlos en bucle", async () => {
    const almacen = crearAlmacenMemoria([evento(0), evento(1)]);
    const transporte = crearTransporte(async (lote) => [
      { id: lote[0]?.id ?? "", estado: "aceptado" },
    ]);
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
    });

    await sincronizador.intentar();

    const restantes = await almacen.listar();
    expect(restantes).toHaveLength(1);
    expect(restantes[0]?.intentos).toBe(1);
    expect(restantes[0]?.proximoIntentoEn).toBe(AHORA + 2_000);
    expect([...entorno.programados.values()].map((timer) => timer.ms)).toEqual([2_000]);
  });

  it("detener cancela el reintento programado", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const transporte = crearTransporte(async () => {
      throw new SinRedError();
    });
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
    });

    await sincronizador.intentar();
    expect(entorno.programados.size).toBe(1);

    sincronizador.detener();

    expect(entorno.programados.size).toBe(0);
  });

  describe("compare-and-set e interleaving", () => {
    it("dos sincronizadores con la misma foto inicial: el fallo tardío de B no resucita el evento liquidado por A", async () => {
      const e = evento({ revision: 0 });
      const almacen = crearAlmacenMemoria([e]);
      const entorno = crearEntorno();

      let resolverB: (() => void) | undefined;
      const bloqueoB = new Promise<void>((res) => {
        resolverB = res;
      });

      // Transporte A liquida de inmediato con 'aceptado'
      const transporteA = crearTransporte(async (lote) =>
        lote.map((item) => ({ id: item.id, estado: "aceptado" as const })),
      );

      // Transporte B se queda esperando a que A termine y luego lanza fallo
      const transporteB = crearTransporte(async () => {
        await bloqueoB;
        throw new SinRedError();
      });

      const sincA = crearSincronizador({
        almacen,
        transporte: transporteA,
        ahora: entorno.ahora,
        programar: entorno.programar,
        cancelar: entorno.cancelar,
        conBloqueo: async (fn) => fn(),
      });

      const sincB = crearSincronizador({
        almacen,
        transporte: transporteB,
        ahora: entorno.ahora,
        programar: entorno.programar,
        cancelar: entorno.cancelar,
        conBloqueo: async (fn) => fn(),
      });

      // B inicia y lee la foto con e (revision: 0)
      const intentoB = sincB.intentar();

      // A corre y liquida aceptado -> borra e de la base
      await sincA.intentar({ inmediato: true });
      expect(await almacen.listar()).toHaveLength(0);

      // Liberar B para que falle tarde
      resolverB?.();
      await intentoB;

      // El evento no debe resucitar
      expect(await almacen.listar()).toHaveLength(0);
    });

    it("si B marca en_revision, el intento de A con foto vieja no borra el evento", async () => {
      const e = evento({ revision: 0 });
      const almacen = crearAlmacenMemoria([e]);
      const entorno = crearEntorno();

      let resolverA: (() => void) | undefined;
      const bloqueoA = new Promise<void>((res) => {
        resolverA = res;
      });

      const transporteA = crearTransporte(async (lote) => {
        await bloqueoA;
        return lote.map((item) => ({ id: item.id, estado: "aceptado" as const }));
      });

      const transporteB = crearTransporte(async (lote) =>
        lote.map((item) => ({ id: item.id, estado: "en_revision" as const })),
      );

      const sincA = crearSincronizador({
        almacen,
        transporte: transporteA,
        ahora: entorno.ahora,
        programar: entorno.programar,
        cancelar: entorno.cancelar,
        conBloqueo: async (fn) => fn(),
      });

      const sincB = crearSincronizador({
        almacen,
        transporte: transporteB,
        ahora: entorno.ahora,
        programar: entorno.programar,
        cancelar: entorno.cancelar,
        conBloqueo: async (fn) => fn(),
      });

      // A inicia y lee foto con e (revision: 0)
      const intentoA = sincA.intentar();

      // B corre y marca en_revision -> e pasa a revision: 1
      await sincB.intentar({ inmediato: true });
      const enRevision = (await almacen.listar())[0]!;
      expect(enRevision.estado).toBe("en_revision");
      expect(enRevision.revision).toBe(1);

      // Liberar A para que intente liquidar con la foto vieja (revision: 0)
      resolverA?.();
      await intentoA;

      // La liquidación vieja de A debió omitirse y el evento en revisión sigue intacto
      const final = (await almacen.listar())[0]!;
      expect(final.estado).toBe("en_revision");
      expect(final.revision).toBe(1);
    });

    it("utiliza conBloqueo por defecto o con navigator.locks si está disponible", async () => {
      const almacen = crearAlmacenMemoria([evento()]);
      const transporte = crearTransporte(aceptarTodo);
      const entorno = crearEntorno();

      let lockSolicitado = false;
      const fakeLocks = {
        request: async <T>(_name: string, fn: () => Promise<T>): Promise<T> => {
          lockSolicitado = true;
          return fn();
        },
      };

      const sinc = crearSincronizador({
        usuarioId: USUARIO_ID,
        almacen,
        transporte,
        ahora: entorno.ahora,
        programar: entorno.programar,
        cancelar: entorno.cancelar,
        conBloqueo: async <T>(fn: () => Promise<T>) =>
          fakeLocks.request(`kintumed-sync:${USUARIO_ID}`, fn),
      });

      await sinc.intentar();
      expect(lockSolicitado).toBe(true);
      expect(await almacen.listar()).toHaveLength(0);
    });
  });
});
