import { ErrorAlmacen, type AlmacenCola } from "./almacen";
import {
  contarCola,
  proximoDespertar,
  seleccionarLote,
  type EstadoIndicadorCola,
  type EventoCola,
} from "./cola";
import { MAX_LOTE_SYNC, REINTENTO_ALMACEN_MS } from "./constantes";
import {
  ServidorError,
  SesionVencidaError,
  SinRedError,
  type ResultadoEnvio,
  type TransporteSync,
} from "./transporte";

export interface OpcionesSincronizador {
  usuarioId?: string;
  almacen: AlmacenCola;
  transporte: TransporteSync;
  ahora?: () => number;
  programar?: (fn: () => void, ms: number) => number;
  cancelar?: (id: number) => void;
  maxLote?: number;
  usuarioVigente?: () => boolean;
  alCambiar?: (estado: EstadoIndicadorCola) => void;
  conBloqueo?: <T>(fn: () => Promise<T>) => Promise<T>;
}

export interface Sincronizador {
  intentar(opciones?: { inmediato?: boolean }): Promise<void>;
  detener(): void;
}

export type TipoErrorSync = "sesion" | "reintentar" | "permanente";

export function clasificarError(error: unknown): TipoErrorSync {
  if (error instanceof SesionVencidaError) return "sesion";
  if (error instanceof ServidorError) {
    if (error.status === 401) return "sesion";
    if (
      error.status === 400 ||
      error.status === 403 ||
      error.status === 404 ||
      error.status === 405 ||
      error.status === 409 ||
      error.status === 410 ||
      error.status === 413 ||
      error.status === 415 ||
      error.status === 422
    ) {
      return "permanente";
    }
  }
  return "reintentar";
}

export function crearSincronizador(opciones: OpcionesSincronizador): Sincronizador {
  const ahora = opciones.ahora ?? Date.now;
  const programar =
    opciones.programar ??
    ((fn: () => void, ms: number) => globalThis.setTimeout(fn, ms) as unknown as number);
  const cancelar =
    opciones.cancelar ??
    ((id: number) => globalThis.clearTimeout(id as unknown as ReturnType<typeof globalThis.setTimeout>));
  const maxLote = opciones.maxLote ?? MAX_LOTE_SYNC;
  const usuarioVigente = opciones.usuarioVigente ?? (() => true);

  const conBloqueo =
    opciones.conBloqueo ??
    (<T>(fn: () => Promise<T>): Promise<T> => {
      const locks = globalThis.navigator?.locks;
      return locks && opciones.usuarioId
        ? (locks.request(`kintumed-sync:${opciones.usuarioId}`, fn) as Promise<T>)
        : fn();
    });

  let enCurso: Promise<void> | null = null;
  let inmediatoPendiente = false;
  let temporizador: number | null = null;
  let detenido = false;
  let ultimoConteo: { pendientes: number; enRevision: number } = { pendientes: 0, enRevision: 0 };

  const notificar = (estado: EstadoIndicadorCola): void => {
    opciones.alCambiar?.(estado);
  };

  const programarSiguiente = (eventos: readonly EventoCola[]): void => {
    if (temporizador !== null) {
      cancelar(temporizador);
      temporizador = null;
    }
    if (detenido) return;

    const proximo = proximoDespertar(eventos);
    if (proximo === null) return;
    temporizador = programar(() => {
      temporizador = null;
      void intentar();
    }, Math.max(0, proximo - ahora()));
  };

  const enviarAislado = async (
    lote: readonly EventoCola[],
  ): Promise<readonly ResultadoEnvio[] | null> => {
    if (detenido || !usuarioVigente()) return null;

    try {
      return await opciones.transporte.enviar(lote);
    } catch (error) {
      if (clasificarError(error) !== "permanente") {
        throw error;
      }
      if (lote.length === 1) {
        return [{ id: lote[0].id, estado: "en_revision" }];
      }
      const medio = Math.ceil(lote.length / 2);
      const izquierda = await enviarAislado(lote.slice(0, medio));
      if (izquierda === null) return null;
      const derecha = await enviarAislado(lote.slice(medio));
      if (derecha === null) return null;
      return [...izquierda, ...derecha];
    }
  };

  const ejecutar = async (inmediato: boolean): Promise<"sin_red" | void> => {
    if (temporizador !== null) {
      cancelar(temporizador);
      temporizador = null;
    }

    try {
      return await conBloqueo(async (): Promise<"sin_red" | void> => {
        if (detenido || !usuarioVigente()) return;

        const eventos = await opciones.almacen.listar();
        if (detenido || !usuarioVigente()) return;

        ultimoConteo = contarCola(eventos);
        const lote = seleccionarLote(eventos, ahora(), { max: maxLote, inmediato });

        if (!lote.length) {
          notificar({
            ...ultimoConteo,
            sincronizando: false,
            ...(ultimoConteo.pendientes === 0 ? { error: undefined } : {}),
          });
          programarSiguiente(eventos);
          return;
        }

        notificar({ ...ultimoConteo, sincronizando: true });

        try {
          if (detenido || !usuarioVigente()) return;

          const resultados = await enviarAislado(lote);
          if (resultados === null) return;
          if (detenido || !usuarioVigente()) return;

          const ahoraMs = ahora();
          await opciones.almacen.liquidar(lote, resultados, ahoraMs);
          if (detenido || !usuarioVigente()) return;

          const restantes = await opciones.almacen.listar();
          if (detenido || !usuarioVigente()) return;

          ultimoConteo = contarCola(restantes);
          notificar({ ...ultimoConteo, sincronizando: false, error: undefined });
          programarSiguiente(restantes);
        } catch (error) {
          if (detenido || !usuarioVigente()) return;

          if (error instanceof ErrorAlmacen) {
            throw error;
          }

          if (error instanceof SesionVencidaError || clasificarError(error) === "sesion") {
            if (temporizador !== null) {
              cancelar(temporizador);
              temporizador = null;
            }
            notificar({ ...ultimoConteo, sincronizando: false, error: "sesion_vencida" });
            return;
          }

          const ahoraMs = ahora();
          await opciones.almacen.marcarReintento(lote, ahoraMs);
          if (detenido || !usuarioVigente()) return;

          const restantes = await opciones.almacen.listar();
          if (detenido || !usuarioVigente()) return;

          ultimoConteo = contarCola(restantes);
          const sinRed = error instanceof SinRedError;
          notificar({
            ...ultimoConteo,
            sincronizando: false,
            error: sinRed ? "sin_red" : "error",
          });
          programarSiguiente(restantes);
          if (sinRed) return "sin_red";
        }
      });
    } catch (error) {
      if (detenido || !usuarioVigente()) return;

      if (error instanceof ErrorAlmacen) {
        if (temporizador !== null) {
          cancelar(temporizador);
          temporizador = null;
        }
        notificar({
          ...ultimoConteo,
          sincronizando: false,
          error: "error_almacen",
        });
        if (!detenido) {
          temporizador = programar(() => {
            temporizador = null;
            void intentar();
          }, REINTENTO_ALMACEN_MS);
        }
        return;
      }

      if (temporizador !== null) {
        cancelar(temporizador);
        temporizador = null;
      }
      notificar({
        ...ultimoConteo,
        sincronizando: false,
        error: "error",
      });
      if (!detenido && usuarioVigente()) {
        temporizador = programar(() => {
          temporizador = null;
          void intentar();
        }, REINTENTO_ALMACEN_MS);
      }
    }
  };

  const procesarIntentos = async (inmediato: boolean): Promise<void> => {
    try {
      let resultado = await ejecutar(inmediato);
      // Si vuelve la red mientras se guarda el fallo, releer la cola con otro
      // bloqueo evita reenviar eventos que otra pestaña ya liquidó.
      while (resultado === "sin_red" && inmediatoPendiente && !detenido && usuarioVigente()) {
        inmediatoPendiente = false;
        resultado = await ejecutar(true);
      }
    } finally {
      inmediatoPendiente = false;
      enCurso = null;
    }
  };

  const intentar = (opcionesIntento: { inmediato?: boolean } = {}): Promise<void> => {
    if (detenido) return Promise.resolve();
    if (enCurso) {
      if (opcionesIntento.inmediato) inmediatoPendiente = true;
      return enCurso;
    }
    enCurso = procesarIntentos(opcionesIntento.inmediato === true);
    return enCurso;
  };

  const detener = (): void => {
    detenido = true;
    if (temporizador !== null) {
      cancelar(temporizador);
      temporizador = null;
    }
  };

  return { intentar, detener };
}
