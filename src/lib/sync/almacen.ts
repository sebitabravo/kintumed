import type { EventoCola, ResultadoEncolar } from "./cola";
import type { ResultadoEnvio } from "./transporte";

export interface ResultadoLiquidacion {
  aplicados: string[];
  omitidos: Array<{ id: string; motivo: "ausente" | "cambio" }>;
}

export type ErrorAlmacenCodigo =
  | "apertura_fallida"
  | "apertura_bloqueada"
  | "operacion_fallida"
  | "usuario_invalido";

export class ErrorAlmacen extends Error {
  readonly codigo: ErrorAlmacenCodigo;
  readonly causa?: unknown;

  constructor(codigo: ErrorAlmacenCodigo, causa?: unknown) {
    super(codigo);
    this.name = "ErrorAlmacen";
    this.codigo = codigo;
    this.causa = causa;
  }
}

export interface AlmacenCola {
  listar(): Promise<EventoCola[]>;
  encolar(nuevo: EventoCola): Promise<ResultadoEncolar>;
  encolarLote?(nuevos: readonly EventoCola[]): Promise<ResultadoEncolar[]>;
  leerAcuses?(ids: readonly string[]): Promise<ReadonlySet<string>>;
  liquidar(
    enviados: readonly EventoCola[],
    resultados: readonly ResultadoEnvio[],
    ahoraMs: number,
  ): Promise<ResultadoLiquidacion>;
  marcarReintento(enviados: readonly EventoCola[], ahoraMs: number): Promise<ResultadoLiquidacion>;
  leerMeta(clave: string): Promise<string | null>;
  guardarMeta(clave: string, valor: string): Promise<void>;
  guardar?(evento: EventoCola): Promise<void>;
  eliminar?(id: string): Promise<void>;
}
