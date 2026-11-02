import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { AlmacenCola } from "../almacen";
import type { EventoCola } from "../cola";
import {
  ALMACEN_EVENTOS,
  ALMACEN_META,
  CLAVE_VERSION_MANIFIESTO,
  EVENTO_COLA_ACTUALIZADA,
  NOMBRE_BD_COLA,
  VERSION_BD_COLA,
} from "../constantes";

interface EsquemaCola extends DBSchema {
  eventos: {
    key: string;
    value: EventoCola;
    indexes: { proximoIntentoEn: number };
  };
  meta: {
    key: string;
    value: string;
  };
}

let apertura: Promise<IDBPDatabase<EsquemaCola>> | null = null;

const avisarCambio = (): void => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_COLA_ACTUALIZADA));
};

function abrirBase(versionManifiesto: string): Promise<IDBPDatabase<EsquemaCola>> {
  if (!apertura) {
    apertura = openDB<EsquemaCola>(NOMBRE_BD_COLA, VERSION_BD_COLA, {
      upgrade(bd) {
        const eventos = bd.createObjectStore(ALMACEN_EVENTOS, { keyPath: "id" });
        eventos.createIndex("proximoIntentoEn", "proximoIntentoEn");
        bd.createObjectStore(ALMACEN_META);
      },
    })
      .then(async (bd) => {
        // La versión vigente se actualiza sin tocar los eventos pendientes de builds anteriores.
        await bd.put(ALMACEN_META, versionManifiesto, CLAVE_VERSION_MANIFIESTO);
        return bd;
      })
      .catch((error: unknown) => {
        apertura = null;
        throw error;
      });
  }
  return apertura;
}

export async function crearAlmacenIdb(versionManifiesto: string): Promise<AlmacenCola> {
  const bd = await abrirBase(versionManifiesto);
  return {
    async listar() {
      return bd.getAll(ALMACEN_EVENTOS);
    },
    async guardar(evento) {
      await bd.put(ALMACEN_EVENTOS, evento);
      avisarCambio();
    },
    async eliminar(id) {
      await bd.delete(ALMACEN_EVENTOS, id);
      avisarCambio();
    },
    async leerMeta(clave) {
      return (await bd.get(ALMACEN_META, clave)) ?? null;
    },
    async guardarMeta(clave, valor) {
      await bd.put(ALMACEN_META, valor, clave);
    },
  };
}
