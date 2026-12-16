const PULSO_CONFIRMACION_MS = 35;

// Confirma al tacto que el registro quedó guardado: la tripulación usa guantes y no siempre mira la pantalla.
// iOS no implementa la API y quien pide menos movimiento tampoco la recibe.
export function vibrarConfirmacion(): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  navigator.vibrate(PULSO_CONFIRMACION_MS);
}
