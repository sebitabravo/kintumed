import type { EventoCola } from "./cola";

export interface AlmacenCola {
  listar(): Promise<EventoCola[]>;
  guardar(evento: EventoCola): Promise<void>;
  eliminar(id: string): Promise<void>;
  leerMeta(clave: string): Promise<string | null>;
  guardarMeta(clave: string, valor: string): Promise<void>;
}

// Implementación en memoria para las pruebas del motor; no se usa en producción.
export function crearAlmacenMemoria(inicial: readonly EventoCola[] = []): AlmacenCola {
  const eventos = new Map(inicial.map((evento) => [evento.id, { ...evento }]));
  const meta = new Map<string, string>();

  return {
    async listar() {
      return [...eventos.values()].map((evento) => ({ ...evento }));
    },
    async guardar(evento) {
      eventos.set(evento.id, { ...evento });
    },
    async eliminar(id) {
      eventos.delete(id);
    },
    async leerMeta(clave) {
      return meta.get(clave) ?? null;
    },
    async guardarMeta(clave, valor) {
      meta.set(clave, valor);
    },
  };
}
