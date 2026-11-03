import { ErrorAlmacen, type AlmacenCola } from "./almacen";
import {
  contarCola,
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
      error.status === 409 ||
      error.status === 413 ||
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

  const conBloqueo =
    opciones.conBloqueo ??
    (<T>(fn: () => Promise<T>): Promise<T> => {
      const locks = globalThis.navigator?.locks;
      return locks && opciones.usuarioId
        ? (locks.request(`kintumed-sync:${opciones.usuarioId}`, fn) as Promise<T>)
        : fn();
    });

  let enCurso: Promise<void> | null = null;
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

    const pendientes = eventos.filter((evento) => evento.estado === "pendiente");
    if (!pendientes.length) return;

    const proximo = pendientes.reduce(
      (min, evento) => (evento.proximoIntentoEn < min ? evento.proximoIntentoEn : min),
      pendientes[0].proximoIntentoEn,
    );
    temporizador = programar(() => {
      temporizador = null;
      void intentar();
    }, Math.max(0, proximo - ahora()));
  };

  const enviarAislado = async (
    lote: readonly EventoCola[],
  ): Promise<readonly ResultadoEnvio[]> => {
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
      const [izq, der] = await Promise.all([
        enviarAislado(lote.slice(0, medio)),
        enviarAislado(lote.slice(medio)),
      ]);
      return [...izq, ...der];
    }
  };

  const ejecutar = async (inmediato: boolean): Promise<void> => {
    if (temporizador !== null) {
      cancelar(temporizador);
      temporizador = null;
    }

    try {
      await conBloqueo(async () => {
        const eventos = await opciones.almacen.listar();
        ultimoConteo = contarCola(eventos);
        const lote = seleccionarLote(eventos, ahora(), { max: maxLote, inmediato });

        if (!lote.length) {
          notificar({ ...ultimoConteo, sincronizando: false });
          programarSiguiente(eventos);
          return;
        }

        notificar({ ...ultimoConteo, sincronizando: true });

        try {
          const resultados = await enviarAislado(lote);
          const ahoraMs = ahora();
          await opciones.almacen.liquidar(lote, resultados, ahoraMs);

          const restantes = await opciones.almacen.listar();
          ultimoConteo = contarCola(restantes);
          notificar({ ...ultimoConteo, sincronizando: false, error: undefined });
          programarSiguiente(restantes);
        } catch (error) {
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

          const restantes = await opciones.almacen.listar();
          ultimoConteo = contarCola(restantes);
          notificar({
            ...ultimoConteo,
            sincronizando: false,
            error: error instanceof SinRedError ? "sin_red" : "error",
          });
          programarSiguiente(restantes);
        }
      });
    } catch (error) {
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

      notificar({
        ...ultimoConteo,
        sincronizando: false,
        error: "error",
      });
    }
  };

  const intentar = (opcionesIntento: { inmediato?: boolean } = {}): Promise<void> => {
    if (detenido) return Promise.resolve();
    if (enCurso) return enCurso;
    const promesa = ejecutar(opcionesIntento.inmediato === true).finally(() => {
      enCurso = null;
    });
    enCurso = promesa;
    return promesa;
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
