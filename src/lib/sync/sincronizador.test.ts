import { describe, expect, it, vi } from "vitest";
import { crearAlmacenMemoria } from "../../../tests/support/almacen-memoria";
import {
  crearEventoCola,
  type EstadoIndicadorCola,
  type EventoCola,
} from "./cola";
import { REINTENTO_ALMACEN_MS } from "./constantes";
import { crearSincronizador } from "./sincronizador";
import {
  SesionVencidaError,
  ServidorError,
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
  it("reprograma el reintento si un error inesperado escapa del ciclo", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const transporte = crearTransporte(aceptarTodo);
    const entorno = crearEntorno();
    let fallarUnaVez = true;
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      conBloqueo: async <T>(fn: () => Promise<T>): Promise<T> => {
        if (fallarUnaVez) {
          fallarUnaVez = false;
          throw new Error("unexpected lock failure");
        }
        return fn();
      },
    });

    await sincronizador.intentar();

    expect(transporte.enviar).not.toHaveBeenCalled();
    expect([...entorno.programados.values()].map((timer) => timer.ms)).toEqual([
      REINTENTO_ALMACEN_MS,
    ]);

    await sincronizador.intentar();

    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    expect(await almacen.listar()).toEqual([]);
  });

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
    expect(guardado?.proximoIntentoEn).toBe(AHORA + 5_000);
    expect([...entorno.programados.values()].map((timer) => timer.ms)).toEqual([5_000]);

    entorno.avanzar(5_000);
    await sincronizador.intentar();
    const [segundo] = await almacen.listar();
    expect(segundo?.intentos).toBe(2);
    expect(segundo?.proximoIntentoEn).toBe(AHORA + 20_000);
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

  it("recuerda la reconexión mientras se guarda el reintento y vuelve a leer la cola", async () => {
    const almacen = crearAlmacenMemoria([evento({ intentos: 1 })]);
    const transporte = crearTransporte(aceptarTodo);
    transporte.enviar.mockRejectedValueOnce(new SinRedError());
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({ almacen, transporte, ...entorno });
    const guardando = Promise.withResolvers<void>();
    const continuar = Promise.withResolvers<void>();
    const marcar = almacen.marcarReintento;
    vi.spyOn(almacen, "marcarReintento").mockImplementationOnce(async (lote, ahora) => {
      guardando.resolve();
      await continuar.promise;
      return marcar(lote, ahora);
    });

    const manual = sincronizador.intentar({ inmediato: true });
    await guardando.promise;
    const online = sincronizador.intentar({ inmediato: true });
    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    continuar.resolve();
    await Promise.all([manual, online]);

    expect(transporte.enviar).toHaveBeenCalledTimes(2);
    expect(transporte.enviar).toHaveBeenNthCalledWith(2, [
      expect.objectContaining({ id: uuid(0), intentos: 2 }),
    ]);
    expect(await almacen.listar()).toEqual([]);
    expect(entorno.programados.size).toBe(0);
  });

  it("agrupa las reconexiones y conserva la espera si sigue sin red", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const transporte = crearTransporte(async () => {
      throw new SinRedError();
    });
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({ almacen, transporte, ...entorno });

    await Promise.all([
      sincronizador.intentar(),
      sincronizador.intentar({ inmediato: true }),
      sincronizador.intentar({ inmediato: true }),
    ]);

    expect(transporte.enviar).toHaveBeenCalledTimes(2);
    expect([...entorno.programados.values()].map((timer) => timer.ms)).toEqual([15_000]);
    expect(await almacen.listar()).toMatchObject([{ id: uuid(0), intentos: 2 }]);
  });

  it.each([
    { error: new SinRedError(), inmediato: false },
    { error: new ServidorError("ocupado", 429), inmediato: true },
    { error: new SesionVencidaError(), inmediato: true },
  ])(
    "respeta la espera o la sesión con $error.name e inmediato=$inmediato",
    async ({ error, inmediato }) => {
      const almacen = crearAlmacenMemoria([evento()]);
      const transporte = crearTransporte(aceptarTodo);
      transporte.enviar.mockRejectedValueOnce(error);
      const entorno = crearEntorno();
      const sincronizador = crearSincronizador({ almacen, transporte, ...entorno });

      await Promise.all([sincronizador.intentar(), sincronizador.intentar({ inmediato })]);

      expect(transporte.enviar).toHaveBeenCalledTimes(1);
      expect(await almacen.listar()).toHaveLength(1);
      expect([...entorno.programados.values()].map((timer) => timer.ms)).toEqual(
        error instanceof SesionVencidaError ? [] : [5_000],
      );
    },
  );

  it("omite lo aceptado por otra pestaña entre el fallo y la reconexión", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const transporte = crearTransporte(aceptarTodo);
    transporte.enviar.mockRejectedValueOnce(new SinRedError());
    const entorno = crearEntorno();
    let bloqueos = 0;
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ...entorno,
      conBloqueo: async <T>(fn: () => Promise<T>) => {
        if (++bloqueos === 2) {
          const lote = await almacen.listar();
          await almacen.liquidar(lote, await aceptarTodo(lote), AHORA);
        }
        return fn();
      },
    });

    await Promise.all([sincronizador.intentar(), sincronizador.intentar({ inmediato: true })]);

    expect(bloqueos).toBe(2);
    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    expect(await almacen.listar()).toEqual([]);
    expect(entorno.programados.size).toBe(0);
  });

  it("descarta la reconexión si cambia la cuenta al liberar el bloqueo", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const transporte = crearTransporte(aceptarTodo);
    transporte.enviar.mockRejectedValueOnce(new SinRedError());
    const entorno = crearEntorno();
    let vigente = true;
    let bloqueos = 0;
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ...entorno,
      usuarioVigente: () => vigente,
      conBloqueo: async <T>(fn: () => Promise<T>) => {
        bloqueos++;
        const resultado = await fn();
        vigente = false;
        return resultado;
      },
    });

    await Promise.all([sincronizador.intentar(), sincronizador.intentar({ inmediato: true })]);

    expect(bloqueos).toBe(1);
    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    expect(await almacen.listar()).toMatchObject([{ id: uuid(0), intentos: 1 }]);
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
    const online = sincronizador.intentar({ inmediato: true });
    expect(transporte.enviar).toHaveBeenCalledTimes(1);

    resolver?.();
    await Promise.all([primero, segundo, online]);
    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    expect(await almacen.listar()).toEqual([]);
    expect(entorno.programados.size).toBe(0);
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
    expect(restantes[0]?.proximoIntentoEn).toBe(AHORA + 5_000);
    expect([...entorno.programados.values()].map((timer) => timer.ms)).toEqual([5_000]);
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

  it("no envía ni lee el almacén si detener() ocurre mientras el lock está en cola", async () => {
    const almacen = crearAlmacenMemoria([evento()]);
    const listar = vi.spyOn(almacen, "listar");
    const escrituras = [
      vi.spyOn(almacen, "encolar"),
      vi.spyOn(almacen, "liquidar"),
      vi.spyOn(almacen, "marcarReintento"),
      vi.spyOn(almacen, "guardar"),
      vi.spyOn(almacen, "eliminar"),
      vi.spyOn(almacen, "guardarMeta"),
    ];
    const transporte = crearTransporte(aceptarTodo);
    const entorno = crearEntorno();
    let callbackEnCola: (() => Promise<unknown>) | undefined;
    let liberarBloqueo: (() => void) | undefined;
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      conBloqueo: <T>(callback: () => Promise<T>) =>
        new Promise<T>((resolve, reject) => {
          callbackEnCola = callback;
          liberarBloqueo = () => {
            void callback().then(resolve, reject);
          };
        }),
    });

    const intento = sincronizador.intentar();
    expect(callbackEnCola).toBeDefined();

    sincronizador.detener();
    liberarBloqueo?.();
    await intento;

    expect(transporte.enviar).not.toHaveBeenCalled();
    expect(listar).not.toHaveBeenCalled();
    expect(escrituras.every((escritura) => escritura.mock.calls.length === 0)).toBe(true);
  });

  it("no envía eventos si la cuenta vigente cambió antes del envío", async () => {
    const pendiente = evento();
    const almacen = crearAlmacenMemoria([pendiente]);
    const transporte = crearTransporte(aceptarTodo);
    const entorno = crearEntorno();
    let comprobaciones = 0;
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      usuarioVigente: () => {
        comprobaciones += 1;
        return comprobaciones < 3;
      },
    });

    await sincronizador.intentar();

    expect(transporte.enviar).not.toHaveBeenCalled();
    expect(await almacen.listar()).toEqual([pendiente]);
    expect(comprobaciones).toBe(3);
  });

  it("no reintenta los envíos divididos después de cambiar la cuenta", async () => {
    const eventos = [evento(0), evento(1)];
    const almacen = crearAlmacenMemoria(eventos);
    let cuentaVigente = true;
    const transporte = crearTransporte(async () => {
      cuentaVigente = false;
      throw new ServidorError("error_cliente", 400);
    });
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      usuarioVigente: () => cuentaVigente,
    });

    await sincronizador.intentar();

    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    expect(await almacen.listar()).toHaveLength(2);
  });

  it("no liquida ni incrementa intentos si la cuenta cambia durante una bisección", async () => {
    const eventos = [evento(0), evento(1)];
    const almacen = crearAlmacenMemoria(eventos);
    const liquidar = vi.spyOn(almacen, "liquidar");
    let cancelarSiguienteChequeo = false;
    let llamadas = 0;
    const transporte = crearTransporte(async (lote) => {
      llamadas += 1;
      if (llamadas === 1) {
        cancelarSiguienteChequeo = true;
        throw new ServidorError("error_cliente", 422);
      }
      return lote.map((item) => ({ id: item.id, estado: "aceptado" as const }));
    });
    const entorno = crearEntorno();
    const sincronizador = crearSincronizador({
      almacen,
      transporte,
      ahora: entorno.ahora,
      programar: entorno.programar,
      cancelar: entorno.cancelar,
      usuarioVigente: () => {
        if (cancelarSiguienteChequeo) {
          cancelarSiguienteChequeo = false;
          return false;
        }
        return true;
      },
    });

    await sincronizador.intentar();

    expect(liquidar).not.toHaveBeenCalled();
    expect(await almacen.listar()).toEqual(eventos);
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

  describe("aislamiento de errores y contención (W6 / B5, B7, M1)", () => {
    it("procesa primero toda la mitad izquierda antes de enviar la mitad derecha", async () => {
      const eventos = [evento(0), evento(1), evento(2), evento(3)];
      const almacen = crearAlmacenMemoria(eventos);
      const llamadas: string[][] = [];
      const transporte = crearTransporte(async (lote) => {
        const ids = lote.map((item) => item.id);
        llamadas.push(ids);
        if (lote.length > 1 && ids.includes(uuid(0))) {
          throw new ServidorError("error_cliente", 422);
        }
        return lote.map((item) => ({ id: item.id, estado: "aceptado" as const }));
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

      expect(llamadas).toEqual([
        [uuid(0), uuid(1), uuid(2), uuid(3)],
        [uuid(0), uuid(1)],
        [uuid(0)],
        [uuid(1)],
        [uuid(2), uuid(3)],
      ]);
      expect(await almacen.listar()).toEqual([]);
    });

    it.each([400, 409, 413, 415, 422])(
      "B5: lote de 50 con error %i en evento 16 aísla el culpable a en_revision y liquida los 49 aceptados",
      async (status) => {
        const eventos = Array.from({ length: 50 }, (_, i) => evento(i));
        const badId = uuid(16);
        let llamadas = 0;
        const transporte = crearTransporte(async (lote) => {
          llamadas++;
          if (lote.some((e) => e.id === badId)) {
            throw new ServidorError("error_cliente", status);
          }
          return lote.map((e) => ({ id: e.id, estado: "aceptado" as const }));
        });
        const almacen = crearAlmacenMemoria(eventos);
        const entorno = crearEntorno();
        const sincronizador = crearSincronizador({
          almacen,
          transporte,
          ahora: entorno.ahora,
          programar: entorno.programar,
          cancelar: entorno.cancelar,
        });

        await sincronizador.intentar();

        expect(llamadas).toBeLessThanOrEqual(14);
        const restantes = await almacen.listar();
        expect(restantes).toHaveLength(1);
        expect(restantes[0]?.id).toBe(badId);
        expect(restantes[0]?.estado).toBe("en_revision");

        // Avanzar el reloj no vuelve a enviar el evento 16
        const llamadasAntes = llamadas;
        entorno.avanzar(100_000);
        await sincronizador.intentar();
        expect(llamadas).toBe(llamadasAntes);
      },
    );

    it("B5: 405 aísla el evento en revisión y no lo reintenta", async () => {
      const pendiente = evento(0);
      let llamadas = 0;
      const transporte = crearTransporte(async () => {
        llamadas++;
        throw new ServidorError("error_cliente", 405);
      });
      const almacen = crearAlmacenMemoria([pendiente]);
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
      expect(restantes[0]).toMatchObject({ id: pendiente.id, estado: "en_revision" });
      const llamadasTrasClasificar = llamadas;
      entorno.avanzar(100_000);
      await sincronizador.intentar();
      expect(llamadas).toBe(llamadasTrasClasificar);
    });

    it.each([403, 404])(
      "B5: error permanente %i aísla el evento culpable y liquida el resto",
      async (status) => {
        const malo = evento(0);
        const bueno = evento(1);
        const transporte = crearTransporte(async (lote) => {
          if (lote.some((e) => e.id === malo.id)) {
            throw new ServidorError("error_cliente", status);
          }
          return lote.map((e) => ({ id: e.id, estado: "aceptado" as const }));
        });
        const almacen = crearAlmacenMemoria([malo, bueno]);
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
        expect(restantes[0]).toMatchObject({ id: malo.id, estado: "en_revision" });
        expect(transporte.enviar).toHaveBeenCalledTimes(3);

        const llamadas = transporte.enviar.mock.calls.length;
        entorno.avanzar(100_000);
        await sincronizador.intentar();
        expect(transporte.enviar).toHaveBeenCalledTimes(llamadas);
      },
    );

    it.each([408, 429, 500])(
      "B5: error reintentable %i aplica backoff y no marca los eventos en revisión",
      async (status) => {
        const eventos = [evento(0), evento(1)];
        const transporte = crearTransporte(async () => {
          throw new ServidorError("error_reintentable", status);
        });
        const almacen = crearAlmacenMemoria(eventos);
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

        const restantes = await almacen.listar();
        expect(restantes).toHaveLength(2);
        expect(restantes.every((e) => e.estado === "pendiente")).toBe(true);
        expect(restantes[0]?.intentos).toBe(1);
        expect(estados.at(-1)?.error).toBe("error");
      },
    );

    it("B7: si listar rechaza con ErrorAlmacen, intentar() resuelve, publica error_almacen y programa reintento en 30s", async () => {
      const almacen = crearAlmacenMemoria([evento(0)], { lanzarEnListar: true });
      const transporte = crearTransporte(aceptarTodo);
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

      // No debe rechazar la promesa
      await expect(sincronizador.intentar()).resolves.toBeUndefined();

      expect(estados.at(-1)?.error).toBe("error_almacen");
      expect([...entorno.programados.values()].map((t) => t.ms)).toEqual([REINTENTO_ALMACEN_MS]);
    });

    it("B7: si liquidar rechaza con ErrorAlmacen, intentar() resuelve, publica error_almacen y programa reintento en 30s", async () => {
      const almacen = crearAlmacenMemoria([evento(0)], { lanzarEnLiquidar: true });
      const transporte = crearTransporte(aceptarTodo);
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

      await expect(sincronizador.intentar()).resolves.toBeUndefined();

      expect(estados.at(-1)?.error).toBe("error_almacen");
      expect([...entorno.programados.values()].map((t) => t.ms)).toEqual([REINTENTO_ALMACEN_MS]);
    });

    it("B7: si marcarReintento rechaza con ErrorAlmacen dentro del catch, intentar() resuelve y publica error_almacen", async () => {
      const almacen = crearAlmacenMemoria([evento(0)], { lanzarEnMarcarReintento: true });
      const transporte = crearTransporte(async () => {
        throw new SinRedError();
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

      await expect(sincronizador.intentar()).resolves.toBeUndefined();

      expect(estados.at(-1)?.error).toBe("error_almacen");
      expect([...entorno.programados.values()].map((t) => t.ms)).toEqual([REINTENTO_ALMACEN_MS]);
    });

    it("M1: fallo de red programa timer; reintento inmediato recibe 401; temporizadores quedan limpios y avanzar no envía nada", async () => {
      const almacen = crearAlmacenMemoria([evento(0)]);
      let llamada = 0;
      const transporte = crearTransporte(async () => {
        llamada++;
        if (llamada === 1) throw new SinRedError();
        throw new SesionVencidaError();
      });
      const entorno = crearEntorno();
      const sincronizador = crearSincronizador({
        almacen,
        transporte,
        ahora: entorno.ahora,
        programar: entorno.programar,
        cancelar: entorno.cancelar,
      });

      // 1. Fallo de red
      await sincronizador.intentar();
      expect(entorno.programados.size).toBe(1);

      // 2. Reintento inmediato que recibe 401
      await sincronizador.intentar({ inmediato: true });
      expect(entorno.programados.size).toBe(0);

      // 3. Avanzar el tiempo no debe disparar ninguna llamada más
      entorno.avanzar(1_000_000);
      expect(transporte.enviar).toHaveBeenCalledTimes(2);
    });
  });
});
