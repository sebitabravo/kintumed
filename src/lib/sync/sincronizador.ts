import type { AlmacenCola } from "./almacen";
import {
  contarCola,
  seleccionarLote,
  type EstadoIndicadorCola,
  type EventoCola,
} from "./cola";
import { MAX_LOTE_SYNC } from "./constantes";
import { SesionVencidaError, SinRedError, type TransporteSync } from "./transporte";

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

    const proximo = Math.min(...pendientes.map((evento) => evento.proximoIntentoEn));
    temporizador = programar(() => {
      temporizador = null;
      void intentar();
    }, Math.max(0, proximo - ahora()));
  };

  const ejecutar = async (inmediato: boolean): Promise<void> => {
    await conBloqueo(async () => {
      const eventos = await opciones.almacen.listar();
      const lote = seleccionarLote(eventos, ahora(), { max: maxLote, inmediato });

      if (!lote.length) {
        notificar({ ...contarCola(eventos), sincronizando: false });
        programarSiguiente(eventos);
        return;
      }

      notificar({ ...contarCola(eventos), sincronizando: true });

      try {
        const resultados = await opciones.transporte.enviar(lote);
        const ahoraMs = ahora();
        await opciones.almacen.liquidar(lote, resultados, ahoraMs);

        const restantes = await opciones.almacen.listar();
        notificar({ ...contarCola(restantes), sincronizando: false });
        programarSiguiente(restantes);
      } catch (error) {
        if (error instanceof SesionVencidaError) {
          if (temporizador !== null) {
            cancelar(temporizador);
            temporizador = null;
          }
          notificar({ ...contarCola(eventos), sincronizando: false, error: "sesion_vencida" });
          return;
        }

        const ahoraMs = ahora();
        await opciones.almacen.marcarReintento(lote, ahoraMs);

        const restantes = await opciones.almacen.listar();
        notificar({
          ...contarCola(restantes),
          sincronizando: false,
          error: error instanceof SinRedError ? "sin_red" : "error",
        });
        programarSiguiente(restantes);
      }
    });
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
