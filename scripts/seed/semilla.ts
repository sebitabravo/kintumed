// Constantes fijas del piloto: la semilla no es configurable, para que dos corridas coincidan.
export const SEMILLA = 20260302;
export const FECHA_BASE = "2026-03-02T12:00:00.000Z";
export const TOTAL_PACIENTES = 150;
// El seed comparte la base local con los fixtures de `tests/integration/_bootstrap.ts`, que reservan
// PAC-0001..PAC-0004 y `codigo_sintetico` es único. Los pacientes del seed arrancan en 1001.
export const PACIENTE_BASE = 1001;
export const FOLIO_BASE = 6001;
export const FAT_BASE = 7001;
// Rango propio de ids de catálogo: no choca con KIN-008 ni con los fixtures de integración (30001+).
export const ID_CATALOGO_BASE = 9001;
export const MARCA_SINTETICA = "KIN-006";
export const MARCA_USUARIO = "Usuario sintético KIN-006";
export const ORIGEN_EVENTO = "pwa";

const DIAS_HISTORIA = 30;
const TOTAL_SOLICITUDES = 200;
const MINUTOS_DIA = 1440;

// Todas las marcas de tiempo salen de FECHA_BASE: nunca del reloj del sistema.
export function minutosDesdeBase(minutos: number): string {
  return new Date(Date.parse(FECHA_BASE) + minutos * 60000).toISOString();
}

export function minutosDeHistoria(indice: number): number {
  const paso = (DIAS_HISTORIA * MINUTOS_DIA) / (TOTAL_SOLICITUDES - 1);
  return -Math.round(indice * paso);
}
