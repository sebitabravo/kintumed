import type { EventoCola } from "./cola";

export interface AlmacenCola {
  listar(): Promise<EventoCola[]>;
  guardar(evento: EventoCola): Promise<void>;
  eliminar(id: string): Promise<void>;
  leerMeta(clave: string): Promise<string | null>;
  guardarMeta(clave: string, valor: string): Promise<void>;
}
