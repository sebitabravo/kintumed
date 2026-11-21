export const ANCHO_BARRA_MIN = 76;
export const ANCHO_BARRA_EXPANDIDA_MIN = 228;
export const ANCHO_BARRA_DEFECTO = 256;
export const ANCHO_BARRA_MAX = 360;
export const UMBRAL_BARRA_COMPACTA = 196;
export const UMBRAL_EXPANSION_BARRA = 148;
export const UMBRAL_RECOLAPSO_BARRA = 116;
export const PASO_TECLADO_BARRA = 16;
export const CLAVE_ANCHO_BARRA = "kintumed_sidebar_width";

export interface ResultadoArrastreBarra {
  ancho: number;
  compacta: boolean;
  animar: boolean;
}

export function acotarAnchoBarra(valor: number): number {
  if (!Number.isFinite(valor)) return ANCHO_BARRA_DEFECTO;
  return Math.min(ANCHO_BARRA_MAX, Math.max(ANCHO_BARRA_MIN, Math.round(valor)));
}

export function normalizarAnchoBarra(valor: number): number {
  if (!Number.isFinite(valor)) return ANCHO_BARRA_DEFECTO;
  const acotado = acotarAnchoBarra(valor);
  if (acotado <= UMBRAL_BARRA_COMPACTA) return ANCHO_BARRA_MIN;
  return Math.max(ANCHO_BARRA_EXPANDIDA_MIN, acotado);
}

export function esBarraCompacta(ancho: number): boolean {
  return acotarAnchoBarra(ancho) <= UMBRAL_BARRA_COMPACTA;
}

export function calcularAnchoEnArrastre(
  anchoPuntero: number,
  compactaActual: boolean,
  inicioCompacta: boolean,
): ResultadoArrastreBarra {
  const acotado = acotarAnchoBarra(anchoPuntero);
  if (!compactaActual) {
    const umbralColapsar = inicioCompacta ? UMBRAL_RECOLAPSO_BARRA : UMBRAL_BARRA_COMPACTA;
    if (acotado <= umbralColapsar) {
      return { ancho: ANCHO_BARRA_MIN, compacta: true, animar: true };
    }
    return { ancho: Math.max(ANCHO_BARRA_EXPANDIDA_MIN, acotado), compacta: false, animar: false };
  }
  const umbralReabrir = inicioCompacta ? UMBRAL_EXPANSION_BARRA : ANCHO_BARRA_EXPANDIDA_MIN;
  if (acotado >= umbralReabrir) {
    return { ancho: Math.max(ANCHO_BARRA_EXPANDIDA_MIN, acotado), compacta: false, animar: true };
  }
  return { ancho: ANCHO_BARRA_MIN, compacta: true, animar: false };
}

export function ajustarAnchoAlSoltar(ancho: number): number {
  return normalizarAnchoBarra(ancho);
}

export function alternarAnchoBarra(ancho: number): number {
  return esBarraCompacta(ancho) ? ANCHO_BARRA_DEFECTO : ANCHO_BARRA_MIN;
}

export function siguienteAnchoTeclado(ancho: number, tecla: string): number | null {
  const actual = normalizarAnchoBarra(ancho);
  switch (tecla) {
    case "ArrowLeft": {
      if (esBarraCompacta(actual)) return ANCHO_BARRA_MIN;
      const siguiente = actual - PASO_TECLADO_BARRA;
      if (siguiente < ANCHO_BARRA_EXPANDIDA_MIN) {
        return actual > ANCHO_BARRA_EXPANDIDA_MIN ? ANCHO_BARRA_EXPANDIDA_MIN : ANCHO_BARRA_MIN;
      }
      return siguiente;
    }
    case "ArrowRight":
      if (esBarraCompacta(actual)) return ANCHO_BARRA_EXPANDIDA_MIN;
      return acotarAnchoBarra(actual + PASO_TECLADO_BARRA);
    case "Home":
      return ANCHO_BARRA_MIN;
    case "End":
      return ANCHO_BARRA_MAX;
    case "Enter":
    case " ":
      return alternarAnchoBarra(actual);
    default:
      return null;
  }
}
