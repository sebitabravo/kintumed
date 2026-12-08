export type TonoToast = "exito" | "info" | "alerta";

export interface DetalleToast {
  mensaje: string;
  tono?: TonoToast;
}

export const EVENTO_TOAST = "kintumed:toast";

export function emitirToast(mensaje: string, tono: TonoToast = "exito"): void {
  if (typeof window === "undefined" || !mensaje.trim()) return;
  window.dispatchEvent(new CustomEvent<DetalleToast>(EVENTO_TOAST, { detail: { mensaje, tono } }));
}
