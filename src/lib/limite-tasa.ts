import { createHmac } from "node:crypto";

// Pre-filtro de tasa por IP en memoria con clave HMAC (nunca almacena la IP en claro).
// Acota password spraying y abuso de recuperación sin requerir servicios externos (Redis).
export interface OpcionesLimiteTasa {
  maxIntentos: number;
  ventanaMs: number;
  maxClaves?: number;
}

export type ResultadoLimiteTasa =
  | { permitido: true }
  | { permitido: false; reintentarEnSegundos: number };

interface RegistroVentana {
  inicioMs: number;
  intentos: number;
}

const MAX_CLAVES_POR_DEFECTO = 2000;

export function esIpBucle(ip: string | null | undefined): boolean {
  if (!ip) return false;
  const limpia = ip.trim().toLowerCase();
  return limpia === "127.0.0.1" || limpia === "::1" || limpia === "::ffff:127.0.0.1" || limpia === "localhost";
}

export function claveIpHmac(ip: string, claveHmac: string): string {
  const normalizada = ip.trim().toLowerCase();
  return `ip:${createHmac("sha256", claveHmac).update(normalizada).digest("hex").slice(0, 32)}`;
}

export class LimiteTasaMemoria {
  private readonly ventanas = new Map<string, RegistroVentana>();
  private readonly maxIntentos: number;
  private readonly ventanaMs: number;
  private readonly maxClaves: number;

  constructor(opciones: OpcionesLimiteTasa) {
    this.maxIntentos = opciones.maxIntentos;
    this.ventanaMs = opciones.ventanaMs;
    this.maxClaves = opciones.maxClaves ?? MAX_CLAVES_POR_DEFECTO;
  }

  consumir(clave: string, ahoraMs: number): ResultadoLimiteTasa {
    const actual = this.ventanas.get(clave);
    if (!actual || ahoraMs - actual.inicioMs >= this.ventanaMs) {
      this.eviccionarSiLleno(ahoraMs);
      this.ventanas.set(clave, { inicioMs: ahoraMs, intentos: 1 });
      return { permitido: true };
    }

    if (actual.intentos >= this.maxIntentos) {
      const restanteMs = Math.max(1000, this.ventanaMs - (ahoraMs - actual.inicioMs));
      return { permitido: false, reintentarEnSegundos: Math.ceil(restanteMs / 1000) };
    }

    actual.intentos += 1;
    return { permitido: true };
  }

  limpiar(): void {
    this.ventanas.clear();
  }

  get tamano(): number {
    return this.ventanas.size;
  }

  private eviccionarSiLleno(ahoraMs: number): void {
    if (this.ventanas.size < this.maxClaves) return;
    for (const [k, registro] of this.ventanas) {
      if (ahoraMs - registro.inicioMs >= this.ventanaMs) {
        this.ventanas.delete(k);
      }
    }
    if (this.ventanas.size < this.maxClaves) return;
    const primera = this.ventanas.keys().next().value;
    if (primera !== undefined) this.ventanas.delete(primera);
  }
}

// 30 peticiones por IP en 15 minutos protegen contra password spraying sin afectar una red compartida normal.
export const limiteTasaLoginIp = new LimiteTasaMemoria({
  maxIntentos: 30,
  ventanaMs: 15 * 60 * 1000,
});

export const limiteTasaRecuperacionIp = new LimiteTasaMemoria({
  maxIntentos: 15,
  ventanaMs: 15 * 60 * 1000,
});
