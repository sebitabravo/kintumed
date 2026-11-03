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
    apertura = openDB<EsquemaCola>(NOMBRE_BD_COLA, VERSION_BD_COLA, {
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
    })
      .then(async (bd) => {
        // La versión vigente se actualiza sin tocar los eventos pendientes de builds anteriores.
        await bd.put(ALMACEN_META, versionManifiesto, CLAVE_VERSION_MANIFIESTO);
        bd.addEventListener?.("close", () => {
          apertura = null;
        });
        return bd;
      })
      .catch((error: unknown) => {
        apertura = null;
        throw new ErrorAlmacen("apertura_fallida", error);
      });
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

export async function crearAlmacenIdb(
  opcionesOVersion: OpcionesAlmacenIdb | string,
): Promise<AlmacenCola> {
  const usuarioId =
    typeof opcionesOVersion === "string" ? "" : opcionesOVersion.usuarioId;
  const versionManifiesto =
    typeof opcionesOVersion === "string"
      ? opcionesOVersion
      : opcionesOVersion.versionManifiesto;

  let bd: IDBPDatabase<EsquemaCola>;
  try {
    bd = await abrirBase(versionManifiesto);
  } catch (error) {
    if (error instanceof ErrorAlmacen) throw error;
    throw new ErrorAlmacen("apertura_fallida", error);
  }

  return {
    async listar(): Promise<EventoCola[]> {
      try {
        if (!usuarioId) return [];
        const eventos = await bd.getAllFromIndex(ALMACEN_EVENTOS, "usuarioId", usuarioId);
        return eventos.filter((evento) => evento.usuarioId === usuarioId);
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async encolar(nuevo: EventoCola): Promise<ResultadoEncolar> {
      if (usuarioId && nuevo.usuarioId !== usuarioId) {
        throw new ErrorAlmacen("usuario_invalido");
      }
      try {
        const tx = bd.transaction(ALMACEN_EVENTOS, "readwrite");
        const store = tx.objectStore(ALMACEN_EVENTOS);
        const existente = await store.get(nuevo.id);
        const res = resolverEncolado(existente, nuevo);
        if (res.resultado === "agregado" || res.resultado === "revision") {
          await store.put(res.evento);
        }
        await tx.done;
        return res;
      } catch (error) {
        if (error instanceof ErrorAlmacen) throw error;
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async liquidar(
      enviados: readonly EventoCola[],
      resultados: readonly ResultadoEnvio[],
      ahoraMs: number,
    ): Promise<ResultadoLiquidacion> {
      try {
        const tx = bd.transaction(ALMACEN_EVENTOS, "readwrite");
        const store = tx.objectStore(ALMACEN_EVENTOS);
        const aplicados: string[] = [];
        const omitidos: Array<{ id: string; motivo: "ausente" | "cambio" }> = [];
        const resPorId = new Map(resultados.map((r) => [r.id, r.estado]));

        for (const enviado of enviados) {
          const actual = await store.get(enviado.id);
          const accion = resolverLiquidacion(actual, enviado, resPorId.get(enviado.id), ahoraMs);
          if (accion.accion === "eliminar") {
            await store.delete(enviado.id);
            aplicados.push(enviado.id);
          } else if (accion.accion === "guardar") {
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

    async marcarReintento(
      enviados: readonly EventoCola[],
      ahoraMs: number,
    ): Promise<ResultadoLiquidacion> {
      try {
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
        await bd.put(ALMACEN_EVENTOS, evento);
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async eliminar(id: string): Promise<void> {
      try {
        await bd.delete(ALMACEN_EVENTOS, id);
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async leerMeta(clave: string): Promise<string | null> {
      try {
        return (await bd.get(ALMACEN_META, clave)) ?? null;
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },

    async guardarMeta(clave: string, valor: string): Promise<void> {
      try {
        await bd.put(ALMACEN_META, valor, clave);
      } catch (error) {
        throw new ErrorAlmacen("operacion_fallida", error);
      }
    },
  };
}
