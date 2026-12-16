import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import {
  ErrorAlmacen,
  type AlmacenCola,
  type ResultadoLiquidacion,
} from "../almacen";
import {
  contarCola,
  resolverEncolado,
  resolverLiquidacion,
  resolverReintento,
  type EventoCola,
  type ResultadoEncolar,
} from "../cola";
import {
  ALMACEN_EVENTOS,
  ALMACEN_META,
  BLOQUEO_APERTURA_MS,
  CLAVE_VERSION_MANIFIESTO,
  NOMBRE_BD_COLA,
  VERSION_BD_COLA,
  VERSION_MANIFIESTO_PWA,
} from "../constantes";
import type { ResultadoEnvio } from "../transporte";

interface EsquemaCola extends DBSchema {
  eventos: {
    key: string;
    value: EventoCola;
    indexes: { usuarioId: string };
  };
  meta: {
    key: string;
    value: string;
  };
}

export interface OpcionesAlmacenIdb {
  usuarioId: string;
  versionManifiesto: string;
}

let apertura: Promise<IDBPDatabase<EsquemaCola>> | null = null;

function abrirBase(versionManifiesto: string): Promise<IDBPDatabase<EsquemaCola>> {
  if (!apertura) {
    let bdActual: IDBPDatabase<EsquemaCola> | null = null;
    let temporizadorBloqueo: ReturnType<typeof setTimeout> | null = null;
    let aperturaBloqueada = false;
    let rechazarBloqueo: ((error: ErrorAlmacen) => void) | null = null;
    let promesaApertura: Promise<IDBPDatabase<EsquemaCola>> | null = null;

    const limpiarTemporizadorBloqueo = (): void => {
      if (temporizadorBloqueo !== null) {
        clearTimeout(temporizadorBloqueo);
        temporizadorBloqueo = null;
      }
    };

    const plazoBloqueo = new Promise<never>((_resolve, reject) => {
      rechazarBloqueo = reject;
    });

    const aperturaBd = openDB<EsquemaCola>(NOMBRE_BD_COLA, VERSION_BD_COLA, {
      upgrade(bd, oldVersion, _newVersion, transaction) {
        if (oldVersion < 1) {
          const eventos = bd.createObjectStore(ALMACEN_EVENTOS, { keyPath: "id" });
          eventos.createIndex("usuarioId", "usuarioId");
          bd.createObjectStore(ALMACEN_META);
        } else if (oldVersion === 1) {
          const store = transaction.objectStore(ALMACEN_EVENTOS);
          const indices = store.indexNames as unknown as DOMStringList;
          if (indices.contains("proximoIntentoEn")) {
            store.deleteIndex("proximoIntentoEn" as unknown as "usuarioId");
          }
          if (!indices.contains("usuarioId")) {
            store.createIndex("usuarioId", "usuarioId");
          }
          if (!bd.objectStoreNames.contains(ALMACEN_META)) {
            bd.createObjectStore(ALMACEN_META);
          }
        }
      },
      blocked() {
        if (aperturaBloqueada || bdActual !== null || temporizadorBloqueo !== null) return;
        temporizadorBloqueo = setTimeout(() => {
          temporizadorBloqueo = null;
          if (bdActual !== null) return;
          aperturaBloqueada = true;
          rechazarBloqueo?.(new ErrorAlmacen("apertura_bloqueada"));
        }, BLOQUEO_APERTURA_MS);
      },
      blocking() {
        bdActual?.close();
        if (apertura === promesaApertura) apertura = null;
      },
      terminated() {
        if (apertura === promesaApertura) apertura = null;
      },
    })
      .then(async (bd) => {
        bdActual = bd;
        limpiarTemporizadorBloqueo();
        if (aperturaBloqueada) {
          bd.close();
          return bd;
        }
        // La versión vigente se actualiza sin tocar los eventos pendientes de builds anteriores.
        await bd.put(ALMACEN_META, versionManifiesto, CLAVE_VERSION_MANIFIESTO);
        bd.addEventListener?.("close", () => {
          if (apertura === promesaApertura) apertura = null;
        });
        return bd;
      })
      .catch((error: unknown) => {
        limpiarTemporizadorBloqueo();
        throw error;
      });

    promesaApertura = Promise.race([aperturaBd, plazoBloqueo]).catch((error: unknown) => {
      limpiarTemporizadorBloqueo();
      if (apertura === promesaApertura) apertura = null;
      if (error instanceof ErrorAlmacen && error.codigo === "apertura_bloqueada") throw error;
      throw new ErrorAlmacen("apertura_fallida", error);
    });
    apertura = promesaApertura;
  }
  return apertura;
}

export async function contarColaUsuario(
  usuarioId: string,
  versionManifiesto: string = VERSION_MANIFIESTO_PWA,
): Promise<{ pendientes: number; enRevision: number }> {
  try {
    const bd = await abrirBase(versionManifiesto);
    const eventos = await bd.getAllFromIndex(ALMACEN_EVENTOS, "usuarioId", usuarioId);
    return contarCola(eventos.filter((e) => e.usuarioId === usuarioId));
  } catch (error) {
    if (error instanceof ErrorAlmacen) throw error;
    throw new ErrorAlmacen("operacion_fallida", error);
  }
}

export async function crearAlmacenIdb(opciones: OpcionesAlmacenIdb): Promise<AlmacenCola> {
  const { usuarioId, versionManifiesto } = opciones;
  if (typeof usuarioId !== "string" || usuarioId.trim().length === 0) {
    throw new ErrorAlmacen("usuario_invalido");
  }

  try {
    await abrirBase(versionManifiesto);
  } catch (error) {
    if (error instanceof ErrorAlmacen) throw error;
    throw new ErrorAlmacen("apertura_fallida", error);
  }

  const claveAcuses = `acuses:${usuarioId}`;
  const parsearAcuses = (valor: string | undefined): string[] => (valor ?? "").split(",").filter(Boolean);
  async function encolarLote(nuevos: readonly EventoCola[]): Promise<ResultadoEncolar[]> {
    if (nuevos.some((evento) => evento.usuarioId !== usuarioId)) throw new ErrorAlmacen("usuario_invalido");
    try {
      const bd = await abrirBase(versionManifiesto);
      const tx = bd.transaction(ALMACEN_EVENTOS, "readwrite");
      const store = tx.objectStore(ALMACEN_EVENTOS);
      const resultados: ResultadoEncolar[] = [];
      try {
        for (const evento of nuevos) {
          const resultado = resolverEncolado(await store.get(evento.id), evento);
          if (resultado.resultado !== "replay") await store.put(resultado.evento);
          resultados.push(resultado);
        }
        await tx.done;
        return resultados;
      } catch (error) {
        try { tx.abort(); } catch { /* La transacción ya terminó. */ }
        await tx.done.catch(() => undefined);
        throw error;
      }
    } catch (error) {
      throw new ErrorAlmacen("operacion_fallida", error);
    }
  }

  return {
    async listar(): Promise<EventoCola[]> {
      try {
        const bd = await abrirBase(versionManifiesto);
        const eventos = await bd.getAllFromIndex(ALMACEN_EVENTOS, "usuarioId", usuarioId);
        return eventos.filter((evento) => evento.usuarioId === usuarioId);
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async encolar(nuevo) {
      return (await encolarLote([nuevo]))[0]!;
    },

    encolarLote,

    async leerAcuses(ids) {
      try {
        const bd = await abrirBase(versionManifiesto);
        const guardados = new Set(parsearAcuses(await bd.get(ALMACEN_META, claveAcuses)));
        return new Set(ids.filter((id) => guardados.has(id)));
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async liquidar(
      enviados: readonly EventoCola[],
      resultados: readonly ResultadoEnvio[],
      ahoraMs: number,
    ): Promise<ResultadoLiquidacion> {
      try {
        const bd = await abrirBase(versionManifiesto);
        const tx = bd.transaction([ALMACEN_EVENTOS, ALMACEN_META], "readwrite");
        const store = tx.objectStore(ALMACEN_EVENTOS);
        const meta = tx.objectStore(ALMACEN_META);
        const acusesNuevos: string[] = [];
        const aplicados: string[] = [];
        const omitidos: Array<{ id: string; motivo: "ausente" | "cambio" }> = [];
        const resPorId = new Map(resultados.map((r) => [r.id, r.estado]));

        for (const enviado of enviados) {
          const actual = await store.get(enviado.id);
          const accion = resolverLiquidacion(actual, enviado, resPorId.get(enviado.id), ahoraMs);
          if (accion.accion === "eliminar") {
            await store.delete(enviado.id);
            acusesNuevos.push(enviado.id);
            aplicados.push(enviado.id);
          } else if (accion.accion === "guardar") {
            await store.put(accion.evento);
            aplicados.push(enviado.id);
          } else {
            omitidos.push({ id: enviado.id, motivo: accion.motivo });
          }
        }
        if (acusesNuevos.length > 0) {
          const anteriores = parsearAcuses(await meta.get(claveAcuses));
          await meta.put([...new Set([...anteriores, ...acusesNuevos])].slice(-256).join(","), claveAcuses);
        }
        await tx.done;
        return { aplicados, omitidos };
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async marcarReintento(
      enviados: readonly EventoCola[],
      ahoraMs: number,
    ): Promise<ResultadoLiquidacion> {
      try {
        const bd = await abrirBase(versionManifiesto);
        const tx = bd.transaction(ALMACEN_EVENTOS, "readwrite");
        const store = tx.objectStore(ALMACEN_EVENTOS);
        const aplicados: string[] = [];
        const omitidos: Array<{ id: string; motivo: "ausente" | "cambio" }> = [];

        for (const enviado of enviados) {
          const actual = await store.get(enviado.id);
          const accion = resolverReintento(actual, enviado, ahoraMs);
          if (accion.accion === "guardar") {
            await store.put(accion.evento);
            aplicados.push(enviado.id);
          } else {
            omitidos.push({ id: enviado.id, motivo: accion.motivo });
          }
        }
        await tx.done;
        return { aplicados, omitidos };
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async guardar(evento: EventoCola): Promise<void> {
      try {
        const bd = await abrirBase(versionManifiesto);
        await bd.put(ALMACEN_EVENTOS, evento);
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async eliminar(id: string): Promise<void> {
      try {
        const bd = await abrirBase(versionManifiesto);
        await bd.delete(ALMACEN_EVENTOS, id);
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async leerMeta(clave: string): Promise<string | null> {
      try {
        const bd = await abrirBase(versionManifiesto);
        return (await bd.get(ALMACEN_META, clave)) ?? null;
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async guardarMeta(clave: string, valor: string): Promise<void> {
      try {
        const bd = await abrirBase(versionManifiesto);
        await bd.put(ALMACEN_META, valor, clave);
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },
  };
}
