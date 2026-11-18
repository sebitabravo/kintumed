export const ANCHO_BARRA_MIN = 76;
export const ANCHO_BARRA_DEFECTO = 256;
export const ANCHO_BARRA_MAX = 360;
export const UMBRAL_BARRA_COMPACTA = 156;
export const UMBRAL_AJUSTE_COMPACTA = 128;
export const PASO_TECLADO_BARRA = 16;
export const CLAVE_ANCHO_BARRA = "kintumed_sidebar_width";

export function acotarAnchoBarra(valor: number): number {
  if (!Number.isFinite(valor)) return ANCHO_BARRA_DEFECTO;
  return Math.min(ANCHO_BARRA_MAX, Math.max(ANCHO_BARRA_MIN, Math.round(valor)));
}

export function esBarraCompacta(ancho: number): boolean {
  return acotarAnchoBarra(ancho) <= UMBRAL_BARRA_COMPACTA;
}

export function ajustarAnchoAlSoltar(ancho: number): number {
  const acotado = acotarAnchoBarra(ancho);
  if (acotado <= UMBRAL_AJUSTE_COMPACTA) return ANCHO_BARRA_MIN;
  if (acotado <= UMBRAL_BARRA_COMPACTA) return UMBRAL_BARRA_COMPACTA + 1;
  return acotado;
}

export function alternarAnchoBarra(ancho: number): number {
  return esBarraCompacta(ancho) ? ANCHO_BARRA_DEFECTO : ANCHO_BARRA_MIN;
}

export function siguienteAnchoTeclado(ancho: number, tecla: string): number | null {
  switch (tecla) {
    case "ArrowLeft":
      return acotarAnchoBarra(ancho - PASO_TECLADO_BARRA);
    case "ArrowRight":
      return acotarAnchoBarra(ancho + PASO_TECLADO_BARRA);
    case "Home":
      return ANCHO_BARRA_MIN;
    case "End":
      return ANCHO_BARRA_MAX;
    case "Enter":
    case " ":
      return alternarAnchoBarra(ancho);
    default:
      return null;
  }
}
