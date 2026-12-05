import { createHmac } from "node:crypto";

// Generador TOTP (RFC 6238) solo para las pruebas E2E: el servidor verifica con GoTrue, no con este módulo.
const ALFABETO_BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PERIODO_SEGUNDOS = 30;

export interface OpcionesTotp {
  secreto: string;
  tiempoMs: number;
  digitos?: number;
}

export function codificarBase32(datos: Buffer): string {
  let bits = 0;
  let acumulado = 0;
  let salida = "";
  for (const byte of datos) {
    acumulado = (acumulado << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += ALFABETO_BASE32[(acumulado >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) salida += ALFABETO_BASE32[(acumulado << (5 - bits)) & 31];
  return salida;
}

export function decodificarBase32(texto: string): Buffer {
  const limpio = texto.toUpperCase().replace(/[\s=]/g, "");
  const bytes: number[] = [];
  let bits = 0;
  let acumulado = 0;
  for (const caracter of limpio) {
    const valor = ALFABETO_BASE32.indexOf(caracter);
    if (valor === -1) throw new Error(`base32: carácter fuera del alfabeto «${caracter}»`);
    acumulado = (acumulado << 5) | valor;
    bits += 5;
    if (bits >= 8) {
      bytes.push((acumulado >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generarCodigoTotp({ secreto, tiempoMs, digitos = 6 }: OpcionesTotp): string {
  const contador = Math.floor(tiempoMs / 1000 / PERIODO_SEGUNDOS);
  const mensaje = Buffer.alloc(8);
  mensaje.writeBigUInt64BE(BigInt(contador));
  const hash = createHmac("sha1", decodificarBase32(secreto)).update(mensaje).digest();
  // Truncamiento dinámico de RFC 4226, sección 5.3.
  const desplazamiento = hash[hash.length - 1] & 0x0f;
  const binario =
    ((hash[desplazamiento] & 0x7f) << 24) |
    (hash[desplazamiento + 1] << 16) |
    (hash[desplazamiento + 2] << 8) |
    hash[desplazamiento + 3];
  return String(binario % 10 ** digitos).padStart(digitos, "0");
}

// Permite esperar al siguiente paso cuando el código podría vencer antes de que llegue al servidor.
export function segundosHastaProximoPaso(tiempoMs: number): number {
  return PERIODO_SEGUNDOS - (Math.floor(tiempoMs / 1000) % PERIODO_SEGUNDOS);
}
