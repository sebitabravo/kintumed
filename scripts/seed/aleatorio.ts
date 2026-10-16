// PRNG determinista (mulberry32). Sin Math.random ni reloj: la misma semilla da la misma secuencia.
export type Rng = () => number;

export function crearRng(semilla: number): Rng {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function enteroEnRango(rng: Rng, minimo: number, maximo: number): number {
  return minimo + Math.floor(rng() * (maximo - minimo + 1));
}

export function elegir<T>(rng: Rng, valores: readonly T[]): T {
  if (valores.length === 0) throw new Error("elegir() requiere al menos un valor.");
  return valores[enteroEnRango(rng, 0, valores.length - 1)] as T;
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Los UUID del seed los genera el propio generador (en producción los genera el dispositivo).
export function crearUuid(rng: Rng): string {
  let hex = "";
  for (let i = 0; i < 32; i += 1) hex += Math.floor(rng() * 16).toString(16);
  const variante = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const grupos = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}`;
  return `${grupos}-${variante}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function esUuidValido(valor: string): boolean {
  return UUID_V4.test(valor);
}
