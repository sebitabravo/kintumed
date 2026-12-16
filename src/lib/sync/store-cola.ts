import { ErrorAlmacen, type AlmacenCola } from "./almacen";
import { crearCanalCola, type CanalCola } from "./canal";
import {
  contarCola,
  crearEventoCola,
  type EntradaEventoCola,
  type EstadoIndicadorCola,
  type EventoCola,
  type ResultadoEncolar,
} from "./cola";
import { crearSincronizador, type Sincronizador } from "./sincronizador";
import { usuarioVigente } from "./vigencia";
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
  usuarioVigente?: () => string | null;
  alCambiarUsuario?: (oyente: (usuario: string | null) => void) => () => void;
  conBloqueo?: <T>(fn: () => Promise<T>) => Promise<T>;
}

type MarcaCaptura = { id: string; ahoraMs: number };

export interface StoreCola {
  iniciar(opciones?: { intentoInicial?: boolean; puedeContinuar?: () => boolean }): Promise<void>;
  detener(): void;
  encolar(entrada: EntradaEventoCola, captura?: MarcaCaptura): Promise<ResultadoEncolar>;
  encolarLote(entradas: readonly EntradaEventoCola[]): Promise<ResultadoEncolar[]>;
  leerAcuses(ids: readonly string[]): Promise<ReadonlySet<string>>;
  reintentar(opciones?: { inmediato?: boolean }): Promise<void>;
  manejarDisparador(tipo: "online" | "pageshow" | "visibility"): void;
  suscribirse(oyente: (estado: EstadoIndicadorCola) => void): () => void;
  leerEstado(): EstadoIndicadorCola;
  // Eventos locales (pendientes y en revisión): la ficha los suma a lo que el servidor ya registró (KIN-025).
  leerEventos(): Promise<EventoCola[]>;
  // Elimina de este dispositivo los eventos que el servidor no aceptó (en revisión). Devuelve cuántos quitó.
  descartarEnRevision(): Promise<number>;
}

let storeActivo: StoreCola | null = null;
let usuarioIdActivo: string | null = null;
let arranqueStore: Promise<StoreCola> | null = null;
let generacionStore = 0;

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
  let desuscribirCambioUsuario: (() => void) | null = null;
  const limpiadoresDom: Array<() => void> = [];
  const leerUsuarioActual = opciones.usuarioVigente ?? (() => opciones.usuarioId);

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
    usuarioVigente: () => usuarioVigente(opciones.usuarioId, leerUsuarioActual()),
    alCambiar: (estadoSinc) => {
      notificar({
        ...estadoActual,
        ...estadoSinc,
        error: "error" in estadoSinc ? estadoSinc.error : estadoActual.error,
      });
      if (estadoSinc.error === "sesion_vencida") detener();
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

  let cuentaCambiada = false;
  const manejarCambioUsuario = (usuario: string | null): void => {
    if (detenido || cuentaCambiada || usuario === opciones.usuarioId) return;

    cuentaCambiada = true;
    notificar({
      ...estadoActual,
      sincronizando: false,
      error: "cuenta_cambiada",
    });
    detener();
  };

  const iniciar = async (
    opcionesInicio: { intentoInicial?: boolean; puedeContinuar?: () => boolean } = {},
  ): Promise<void> => {
    if (iniciado || detenido) return;
    iniciado = true;

    // Escuchar canal entre pestañas
    desuscribirCanal = canal.suscribirse((mensaje) => {
      if (mensaje.tipo === "encolado") {
        void refrescarConteo().then(() => {
          void reintentar({ inmediato: false });
        });
      } else if (mensaje.tipo === "actualizado") {
        void refrescarConteo();
      }
    });

    const desuscribir = (opciones.alCambiarUsuario ?? (() => () => {}))(manejarCambioUsuario);
    if (detenido) desuscribir();
    else desuscribirCambioUsuario = desuscribir;
    if (detenido) return;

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
    if (detenido || (opcionesInicio.puedeContinuar && !opcionesInicio.puedeContinuar())) {
      detener();
      return;
    }
    if (!detenido) manejarCambioUsuario(leerUsuarioActual());
    if (detenido) return;

    if (opcionesInicio.intentoInicial !== false) {
      if (opcionesInicio.puedeContinuar && !opcionesInicio.puedeContinuar()) {
        detener();
        return;
      }
      await reintentar({ inmediato: true });
    }
  };

  const detener = (): void => {
    if (detenido) return;
    detenido = true;
    sincronizador.detener();
    desuscribirCambioUsuario?.();
    desuscribirCambioUsuario = null;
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

  const encolarLote = async (
    entradas: readonly EntradaEventoCola[],
    captura?: MarcaCaptura,
  ): Promise<ResultadoEncolar[]> => {
    if (entradas.length === 0) return [];
    try {
      const ahoraMs = captura?.ahoraMs ?? ahora();
      const creados = entradas.map((entrada) => crearEventoCola(entrada, {
        usuarioId: opciones.usuarioId,
        versionManifiesto: opciones.versionManifiesto,
        ahoraMs,
        generarUuid: captura ? () => captura.id : undefined,
      }));
      const primero = creados[0]!;
      const eventos = creados.map((evento, orden) => creados.length === 1
        ? evento
        : { ...evento, grupoLocal: { id: primero.id, orden } });
      if (eventos.length > 1 && !opciones.almacen.encolarLote) throw new ErrorAlmacen("operacion_fallida");
      const resultados = eventos.length === 1
        ? [await opciones.almacen.encolar(primero)]
        : await opciones.almacen.encolarLote!(eventos);
      await refrescarConteo();
      const novedad = resultados.find((res) => res.resultado !== "replay");
      if (novedad) {
        canal.publicar({ tipo: "encolado", id: novedad.evento.id });
        void sincronizador.intentar({ inmediato: false }).catch(() => {
          notificar({ ...estadoActual, error: "error_almacen" });
        });
      }
      return resultados;
    } catch (error) {
      notificar({ ...estadoActual, error: "error_almacen" });
      throw error;
    }
  };

  const encolar = async (entrada: EntradaEventoCola, captura?: MarcaCaptura): Promise<ResultadoEncolar> =>
    (await encolarLote([entrada], captura))[0]!;

  const leerAcuses = async (ids: readonly string[]): Promise<ReadonlySet<string>> =>
    opciones.almacen.leerAcuses?.(ids) ?? new Set<string>();

  const suscribirse = (oyente: (estado: EstadoIndicadorCola) => void): (() => void) => {
    suscriptores.add(oyente);
    oyente(estadoActual);
    return () => {
      suscriptores.delete(oyente);
    };
  };

  const leerEstado = (): EstadoIndicadorCola => estadoActual;

  const leerEventos = (): Promise<EventoCola[]> => opciones.almacen.listar();

  const descartarEnRevision = async (): Promise<number> => {
    const eliminar = opciones.almacen.eliminar?.bind(opciones.almacen);
    if (!eliminar) return 0;
    try {
      const enRevision = (await opciones.almacen.listar()).filter((evento) => evento.estado === "en_revision");
      for (const evento of enRevision) await eliminar(evento.id);
      await refrescarConteo();
      if (enRevision.length > 0) canal.publicar({ tipo: "actualizado" });
      return enRevision.length;
    } catch (error) {
      notificar({ ...estadoActual, error: "error_almacen" });
      throw error;
    }
  };

  const instancia: StoreCola = {
    iniciar,
    detener,
    encolar,
    encolarLote: (entradas) => encolarLote(entradas),
    leerAcuses,
    reintentar,
    manejarDisparador,
    suscribirse,
    leerEstado,
    leerEventos,
    descartarEnRevision,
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
  const generacion = ++generacionStore;
  const nuevoStore = crearStoreCola(opciones);
  arranqueStore = Promise.resolve().then(async () => {
    try {
      await nuevoStore.iniciar({ intentoInicial: false, puedeContinuar: () => generacion === generacionStore });
      if (generacion === generacionStore) {
        storeActivo = nuevoStore;
        void nuevoStore.reintentar({ inmediato: true });
      } else {
        nuevoStore.detener();
      }
      return nuevoStore;
    } catch (error) {
      nuevoStore.detener();
      if (generacion === generacionStore) {
        arranqueStore = null;
        storeActivo = null;
        usuarioIdActivo = null;
      }
      throw error;
    }
  });

  return arranqueStore;
}
