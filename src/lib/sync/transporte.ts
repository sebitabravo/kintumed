import type { EventoCola, ResultadoEvento } from "./cola";

export interface ResultadoEnvio {
  id: string;
  estado: ResultadoEvento;
}

export interface TransporteSync {
  enviar(eventos: readonly EventoCola[]): Promise<readonly ResultadoEnvio[]>;
}

export class SinRedError extends Error {
  constructor(causa?: unknown) {
    super("sin_red", { cause: causa });
    this.name = "SinRedError";
  }
}

export class SesionVencidaError extends Error {
  constructor() {
    super("sesion_vencida");
    this.name = "SesionVencidaError";
  }
}

export class ServidorError extends Error {
  readonly status: number;

  constructor(mensaje: string, status: number) {
    super(mensaje);
    this.name = "ServidorError";
    this.status = status;
  }
}
