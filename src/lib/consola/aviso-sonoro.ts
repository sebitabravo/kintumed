// Utilidades de ergonomía operativa para la bandeja en vivo: frescura de lectura y avisos sonoros opt-in
// con Web Audio API (sin archivos multimedia ni dependencias externas).

export const CLAVE_PREFERENCIA_SONIDO = "kintumed:bandeja:sonido";
export const UMBRAL_OBSOLESCENCIA_MS = 120_000;

export function esLecturaObsoleta(
  actualizadoEnMs: number | null,
  ahoraMs: number,
  umbralMs = UMBRAL_OBSOLESCENCIA_MS,
): boolean {
  if (actualizadoEnMs === null || !Number.isFinite(actualizadoEnMs)) return false;
  return ahoraMs - actualizadoEnMs >= umbralMs;
}

export function formatearFrescura(actualizadoEnMs: number, ahoraMs: number): string {
  const diffSeg = Math.max(0, Math.floor((ahoraMs - actualizadoEnMs) / 1000));
  if (diffSeg < 60) return "hace menos de 1 min";
  const minutos = Math.floor(diffSeg / 60);
  if (minutos === 1) return "hace 1 min";
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  return horas === 1 ? "hace 1 h" : `hace ${horas} h`;
}

export function leerPreferenciaSonido(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(CLAVE_PREFERENCIA_SONIDO) === "1";
  } catch {
    return false;
  }
}

export function guardarPreferenciaSonido(activo: boolean): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(CLAVE_PREFERENCIA_SONIDO, activo ? "1" : "0");
    }
  } catch {
    // Ignora navegadores con almacenamiento restringido.
  }
}

export type TipoAvisoSonoro = "cambio" | "urgente";

export function reproducirAvisoSonoro(tipo: TipoAvisoSonoro): boolean {
  if (typeof window === "undefined") return false;
  const AudioCtor = window.AudioContext;
  if (typeof AudioCtor !== "function") return false;

  try {
    const ctx = new AudioCtor();
    const notas = tipo === "urgente" ? [880, 1046.5] : [659.25];
    const inicio = ctx.currentTime;
    notas.forEach((frecuencia, indice) => {
      const osc = ctx.createOscillator();
      const ganancia = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(frecuencia, inicio + indice * 0.14);
      ganancia.gain.setValueAtTime(0.001, inicio + indice * 0.14);
      ganancia.gain.exponentialRampToValueAtTime(0.08, inicio + indice * 0.14 + 0.02);
      ganancia.gain.exponentialRampToValueAtTime(0.001, inicio + indice * 0.14 + 0.12);
      osc.connect(ganancia);
      ganancia.connect(ctx.destination);
      osc.start(inicio + indice * 0.14);
      osc.stop(inicio + indice * 0.14 + 0.13);
    });
    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 500);
    return true;
  } catch {
    return false;
  }
}
