// Desfase tolerado entre el reloj del dispositivo y el del servidor. La base aplica la misma cota (00064).
export const TOLERANCIA_RELOJ_MS = 5 * 60 * 1000;

// Una hora futura congelaría la cadena de hitos (hito_hora_incoherente) y sesgaría los KPI. El servidor la
// rechaza antes de consultar la base, así que protege aunque 00064 aún no esté aplicada en un entorno.
export function horaDispositivoAdmisible(ocurridoEn: string, ahoraMs: number): boolean {
  return Date.parse(ocurridoEn) <= ahoraMs + TOLERANCIA_RELOJ_MS;
}
