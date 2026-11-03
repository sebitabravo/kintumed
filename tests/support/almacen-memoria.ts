import { ErrorAlmacen, type AlmacenCola, type ResultadoLiquidacion } from "@/lib/sync/almacen";
import {
  resolverEncolado,
  resolverLiquidacion,
  resolverReintento,
  type EventoCola,
  type ResultadoEncolar,
} from "@/lib/sync/cola";
import type { ResultadoEnvio } from "@/lib/sync/transporte";

export interface OpcionesAlmacenMemoria {
  usuarioId?: string;
  lanzarEnOperacion?: boolean;
  lanzarEnListar?: boolean;
  lanzarEnLiquidar?: boolean;
  lanzarEnMarcarReintento?: boolean;
}

// Implementación en memoria para las pruebas del motor; no se usa en producción.
export function crearAlmacenMemoria(
  inicial: readonly EventoCola[] = [],
  opciones: OpcionesAlmacenMemoria = {},
): AlmacenCola {
  const eventos = new Map(inicial.map((evento) => [evento.id, { ...evento }]));
  const meta = new Map<string, string>();

  const comprobarFallo = () => {
    if (opciones.lanzarEnOperacion) {
      throw new ErrorAlmacen("operacion_fallida");
    }
  };

  return {
    async listar() {
      comprobarFallo();
      if (opciones.lanzarEnListar) throw new ErrorAlmacen("operacion_fallida");
      const todos = [...eventos.values()].map((evento) => ({ ...evento }));
      return opciones.usuarioId
        ? todos.filter((evento) => evento.usuarioId === opciones.usuarioId)
        : todos;
    },
    async encolar(nuevo: EventoCola): Promise<ResultadoEncolar> {
      comprobarFallo();
      if (opciones.usuarioId && nuevo.usuarioId !== opciones.usuarioId) {
        throw new ErrorAlmacen("usuario_invalido");
      }
      const res = resolverEncolado([...eventos.values()], nuevo);
      if (res.resultado !== "replay") {
        eventos.set(res.evento.id, { ...res.evento });
      }
      return res;
    },
    async liquidar(
      enviados: readonly EventoCola[],
      resultados: readonly ResultadoEnvio[],
      ahoraMs: number,
    ): Promise<ResultadoLiquidacion> {
      comprobarFallo();
      if (opciones.lanzarEnLiquidar) throw new ErrorAlmacen("operacion_fallida");
      const aplicados: string[] = [];
      const omitidos: Array<{ id: string; motivo: "ausente" | "cambio" }> = [];
      const resPorId = new Map(resultados.map((r) => [r.id, r.estado]));

      const siguiente = new Map(eventos);
      for (const enviado of enviados) {
        const actual = siguiente.get(enviado.id);
        const accion = resolverLiquidacion(actual, enviado, resPorId.get(enviado.id), ahoraMs);
        if (accion.accion === "eliminar") {
          siguiente.delete(enviado.id);
          aplicados.push(enviado.id);
        } else if (accion.accion === "guardar") {
          siguiente.set(enviado.id, accion.evento);
          aplicados.push(enviado.id);
        } else {
          omitidos.push({ id: enviado.id, motivo: accion.motivo });
        }
      }

      eventos.clear();
      for (const [k, v] of siguiente) {
        eventos.set(k, v);
      }

      return { aplicados, omitidos };
    },
    async marcarReintento(
      enviados: readonly EventoCola[],
      ahoraMs: number,
    ): Promise<ResultadoLiquidacion> {
      comprobarFallo();
      if (opciones.lanzarEnMarcarReintento) throw new ErrorAlmacen("operacion_fallida");
      const aplicados: string[] = [];
      const omitidos: Array<{ id: string; motivo: "ausente" | "cambio" }> = [];

      const siguiente = new Map(eventos);
      for (const enviado of enviados) {
        const actual = siguiente.get(enviado.id);
        const accion = resolverReintento(actual, enviado, ahoraMs);
        if (accion.accion === "guardar") {
          siguiente.set(enviado.id, accion.evento);
          aplicados.push(enviado.id);
        } else {
          omitidos.push({ id: enviado.id, motivo: accion.motivo });
        }
      }

      eventos.clear();
      for (const [k, v] of siguiente) {
        eventos.set(k, v);
      }

      return { aplicados, omitidos };
    },
    async guardar(evento) {
      comprobarFallo();
      eventos.set(evento.id, { ...evento });
    },
    async eliminar(id) {
      comprobarFallo();
      eventos.delete(id);
    },
    async leerMeta(clave) {
      comprobarFallo();
      return meta.get(clave) ?? null;
    },
    async guardarMeta(clave, valor) {
      comprobarFallo();
      meta.set(clave, valor);
    },
  };
}
