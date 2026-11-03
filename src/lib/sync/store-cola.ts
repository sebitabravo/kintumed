import type { AlmacenCola } from "./almacen";
import { crearCanalCola, type CanalCola } from "./canal";
import {
  contarCola,
  crearEventoCola,
  type EntradaEventoCola,
  type EstadoIndicadorCola,
  type ResultadoEncolar,
} from "./cola";
import { crearSincronizador, type Sincronizador } from "./sincronizador";
import type { TransporteSync } from "./transporte";
import { EVENTO_COLA_ACTUALIZADA } from "./constantes";

export interface OpcionesStoreCola {
  usuarioId: string;
  versionManifiesto: string;
  almacen: AlmacenCola;
  transporte: TransporteSync;
  ahora?: () => number;
  programar?: (fn: () => void, ms: number) => number;
  cancelar?: (id: number) => void;
  canal?: CanalCola;
  conBloqueo?: <T>(fn: () => Promise<T>) => Promise<T>;
}

export interface StoreCola {
  iniciar(opciones?: { intentoInicial?: boolean }): Promise<void>;
  detener(): void;
  encolar(entrada: EntradaEventoCola): Promise<ResultadoEncolar>;
  reintentar(opciones?: { inmediato?: boolean }): Promise<void>;
  manejarDisparador(tipo: "online" | "pageshow" | "visibility"): void;
  suscribirse(oyente: (estado: EstadoIndicadorCola) => void): () => void;
  leerEstado(): EstadoIndicadorCola;
}

let storeActivo: StoreCola | null = null;
let usuarioIdActivo: string | null = null;
let arranqueStore: Promise<StoreCola> | null = null;

export function crearStoreCola(opciones: OpcionesStoreCola): StoreCola {
  const ahora = opciones.ahora ?? Date.now;
  const canal = opciones.canal ?? crearCanalCola();
  const suscriptores = new Set<(estado: EstadoIndicadorCola) => void>();

  let estadoActual: EstadoIndicadorCola = {
    pendientes: 0,
    enRevision: 0,
    sincronizando: false,
  };

  let iniciado = false;
  let detenido = false;
  let desuscribirCanal: (() => void) | null = null;
  const limpiadoresDom: Array<() => void> = [];

  const notificar = (nuevo: EstadoIndicadorCola) => {
    estadoActual = nuevo;
    suscriptores.forEach((oyente) => oyente(nuevo));
  };

  const sincronizador: Sincronizador = crearSincronizador({
    usuarioId: opciones.usuarioId,
    almacen: opciones.almacen,
    transporte: opciones.transporte,
    ahora: opciones.ahora,
    programar: opciones.programar,
    cancelar: opciones.cancelar,
    conBloqueo: opciones.conBloqueo,
    alCambiar: (estadoSinc) => {
      notificar({
        ...estadoActual,
        ...estadoSinc,
        error: "error" in estadoSinc ? estadoSinc.error : estadoActual.error,
      });
    },
  });

  const refrescarConteo = async (): Promise<void> => {
    try {
      const eventos = await opciones.almacen.listar();
      const conteo = contarCola(eventos);
      notificar({
        ...estadoActual,
        pendientes: conteo.pendientes,
        enRevision: conteo.enRevision,
      });
    } catch {
      notificar({
        ...estadoActual,
        error: "error_almacen",
      });
    }
  };

  const reintentar = async (opcionesReintento: { inmediato?: boolean } = { inmediato: true }): Promise<void> => {
    if (detenido) return;
    try {
      await sincronizador.intentar(opcionesReintento);
    } catch {
      // Los errores se notifican a través del callback del sincronizador
    }
  };

  const manejarDisparador = (tipo: "online" | "pageshow" | "visibility"): void => {
    if (detenido) return;
    if (tipo === "online") {
      void reintentar({ inmediato: true });
    } else {
      void reintentar({ inmediato: false });
    }
  };

  const iniciar = async (opcionesInicio: { intentoInicial?: boolean } = {}): Promise<void> => {
    if (iniciado || detenido) return;
    iniciado = true;

    // Escuchar canal entre pestañas
    desuscribirCanal = canal.suscribirse((mensaje) => {
      if (mensaje.tipo === "encolado") {
        void refrescarConteo().then(() => {
          void reintentar({ inmediato: false });
        });
      }
    });

    // Instalar escuchadores del navegador si está presente
    if (typeof window !== "undefined") {
      const onOnline = () => manejarDisparador("online");
      const onPageshow = () => manejarDisparador("pageshow");
      const onVisibility = () => {
        if (document.visibilityState === "visible") manejarDisparador("visibility");
      };
      const onPagehide = (event: PageTransitionEvent) => {
        if (!event.persisted) {
          detener();
        }
      };

      const onColaActualizada = () => {
        void refrescarConteo().then(() => {
          void reintentar({ inmediato: false });
        });
      };

      window.addEventListener("online", onOnline);
      window.addEventListener("pageshow", onPageshow);
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("pagehide", onPagehide);
      window.addEventListener(EVENTO_COLA_ACTUALIZADA, onColaActualizada);

      limpiadoresDom.push(
        () => window.removeEventListener("online", onOnline),
        () => window.removeEventListener("pageshow", onPageshow),
        () => document.removeEventListener("visibilitychange", onVisibility),
        () => window.removeEventListener("pagehide", onPagehide),
        () => window.removeEventListener(EVENTO_COLA_ACTUALIZADA, onColaActualizada),
      );
    }

    await refrescarConteo();

    if (opcionesInicio.intentoInicial !== false) {
      await reintentar({ inmediato: true });
    }
  };

  const detener = (): void => {
    if (detenido) return;
    detenido = true;
    sincronizador.detener();
    desuscribirCanal?.();
    desuscribirCanal = null;
    canal.cerrar();
    limpiadoresDom.forEach((limpiar) => limpiar());
    limpiadoresDom.length = 0;
    if (storeActivo === instancia) {
      storeActivo = null;
      usuarioIdActivo = null;
      arranqueStore = null;
    }
  };

  const encolar = async (entrada: EntradaEventoCola): Promise<ResultadoEncolar> => {
    try {
      const evento = crearEventoCola(entrada, {
        usuarioId: opciones.usuarioId,
        versionManifiesto: opciones.versionManifiesto,
        ahoraMs: ahora(),
      });

      const res = await opciones.almacen.encolar(evento);
      await refrescarConteo();

      if (res.resultado !== "replay") {
        canal.publicar({ tipo: "encolado", id: res.evento.id });
        void sincronizador.intentar({ inmediato: false }).catch(() => {
          notificar({
            ...estadoActual,
            error: "error_almacen",
          });
        });
      }

      return res;
    } catch (error) {
      notificar({
        ...estadoActual,
        error: "error_almacen",
      });
      throw error;
    }
  };

  const suscribirse = (oyente: (estado: EstadoIndicadorCola) => void): (() => void) => {
    suscriptores.add(oyente);
    oyente(estadoActual);
    return () => {
      suscriptores.delete(oyente);
    };
  };

  const leerEstado = (): EstadoIndicadorCola => estadoActual;

  const instancia: StoreCola = {
    iniciar,
    detener,
    encolar,
    reintentar,
    manejarDisparador,
    suscribirse,
    leerEstado,
  };

  return instancia;
}

export async function obtenerStoreCola(opciones: OpcionesStoreCola): Promise<StoreCola> {
  if (storeActivo && usuarioIdActivo === opciones.usuarioId) {
    return storeActivo;
  }

  if (arranqueStore && usuarioIdActivo === opciones.usuarioId) {
    return arranqueStore;
  }

  if (storeActivo && usuarioIdActivo !== opciones.usuarioId) {
    storeActivo.detener();
    storeActivo = null;
    usuarioIdActivo = null;
  }

  usuarioIdActivo = opciones.usuarioId;
  arranqueStore = (async () => {
    const nuevoStore = crearStoreCola(opciones);
    await nuevoStore.iniciar();
    storeActivo = nuevoStore;
    return nuevoStore;
  })().catch((error) => {
    arranqueStore = null;
    storeActivo = null;
    usuarioIdActivo = null;
    throw error;
  });

  return arranqueStore;
}
