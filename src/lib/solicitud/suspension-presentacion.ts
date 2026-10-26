import { transicionar, type EstadoSolicitud } from "../estados.ts";
import {
  esquemaReprogramacion, esquemaSuspension, revisarPiiSuspension, type Reprogramacion, type Suspension,
} from "./suspension.ts";

const MENSAJES: Record<string, string> = {
  motivo_requerido: "Seleccione un motivo de suspensión para continuar.",
  motivo_invalido: "Seleccione un motivo de suspensión válido.",
  observacion_invalida: "La observación debe tener como máximo 300 caracteres.",
  posible_pii: "Use solo datos sintéticos en la observación.",
  observacion_con_pii: "Use solo datos sintéticos en la observación.",
  texto_con_pii: "Use solo datos sintéticos en la observación.",
  sin_intentos: "Para suspender por cupo debe existir al menos un intento de cama.",
  estado_invalido: "La solicitud ya no permite esta acción. Recargue la página.",
  origen_ya_reprogramado: "La solicitud ya tiene una reprogramación. Recargue la página.",
  solicitud_no_encontrada: "No se encontró la solicitud. Vuelva a la bandeja.",
  rol_no_autorizado: "Su rol no permite esta acción.",
  sesion_requerida: "Inicie sesión para continuar.",
  catalogo_inactivo: "Un elemento del catálogo ya no está vigente. Revise la solicitud.",
  datos_invalidos: "Verifique los datos ingresados y la longitud de la observación.",
  error_interno: "No se pudo actualizar la solicitud. Intente nuevamente.",
};

export function mensajeErrorSuspension(codigo: string): string {
  return (Object.hasOwn(MENSAJES, codigo) ? MENSAJES[codigo] : undefined) ?? MENSAJES.error_interno;
}

export function puedeSuspenderSolicitud(estado: EstadoSolicitud | null): boolean {
  return transicionar(estado, "suspender", { motivo: "motivo informado" }).ok;
}

export function prepararSuspension(
  solicitudId: string,
  motivoSuspensionId: number | undefined,
  observacion: string,
): { ok: true; datos: Suspension } | { ok: false; codigo: string } {
  if (motivoSuspensionId === undefined) return { ok: false, codigo: "motivo_requerido" };
  const resultado = esquemaSuspension.safeParse({ solicitudId, motivoSuspensionId, observacion });
  if (!resultado.success) return { ok: false, codigo: "observacion_invalida" };
  if (revisarPiiSuspension(resultado.data).length) return { ok: false, codigo: "posible_pii" };
  return { ok: true, datos: resultado.data };
}

export function puedeReprogramarSolicitud(estado: EstadoSolicitud | null): boolean {
  return transicionar(estado, "reprogramar", { solicitudOrigenId: "origen informado" }).ok;
}

export function prepararReprogramacion(
  origenId: string,
  observacion: string,
): { ok: true; datos: Reprogramacion } | { ok: false; codigo: string } {
  const resultado = esquemaReprogramacion.safeParse({ origenId, observacion });
  if (!resultado.success) return { ok: false, codigo: "datos_invalidos" };
  if (revisarPiiSuspension(resultado.data).length) return { ok: false, codigo: "posible_pii" };
  return { ok: true, datos: resultado.data };
}
