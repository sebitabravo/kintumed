import type { AlmacenCola } from "./almacen";
import {
  aplicarResultados,
  contarCola,
  programarFallo,
  seleccionarLote,
  type EstadoIndicadorCola,
  type EventoCola,
} from "./cola";
import { MAX_LOTE_SYNC } from "./constantes";
import { SesionVencidaError, SinRedError, type TransporteSync } from "./transporte";

export interface OpcionesSincronizador {
  almacen: AlmacenCola;
  transporte: TransporteSync;
  ahora?: () => number;
  programar?: (fn: () => void, ms: number) => number;
  cancelar?: (id: number) => void;
  maxLote?: number;
  alCambiar?: (estado: EstadoIndicadorCola) => void;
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
      const { eliminar, guardar } = aplicarResultados(lote, resultados);
      const conResultado = new Set(resultados.map((resultado) => resultado.id));
      const ahoraMs = ahora();
      // Un id ausente en la respuesta no se descarta: se reprograma para no entrar en un bucle inmediato.
      const sinResultado = lote
        .filter((evento) => !conResultado.has(evento.id))
        .map((evento) => programarFallo(evento, ahoraMs));

      await Promise.all([
        ...eliminar.map((id) => opciones.almacen.eliminar(id)),
        ...guardar.map((evento) => opciones.almacen.guardar(evento)),
        ...sinResultado.map((evento) => opciones.almacen.guardar(evento)),
      ]);

      const restantes = await opciones.almacen.listar();
      notificar({ ...contarCola(restantes), sincronizando: false });
      programarSiguiente(restantes);
    } catch (error) {
      if (error instanceof SesionVencidaError) {
        notificar({ ...contarCola(eventos), sincronizando: false, error: "sesion_vencida" });
        return;
      }

      const ahoraMs = ahora();
      const fallidos = lote.map((evento) => programarFallo(evento, ahoraMs));
      await Promise.all(fallidos.map((evento) => opciones.almacen.guardar(evento)));

      const restantes = await opciones.almacen.listar();
      notificar({
        ...contarCola(restantes),
        sincronizando: false,
        error: error instanceof SinRedError ? "sin_red" : "error",
      });
      programarSiguiente(restantes);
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
