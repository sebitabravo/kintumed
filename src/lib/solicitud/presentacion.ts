// Formulario de evaluación de la solicitud (CU-03, CU-04, CU-06; KIN-010): etiquetas, mensajes y
// armado del payload. Dominio puro: la isla y el endpoint comparten los mismos esquemas Zod.

import type { EstadoSolicitud } from "../estados.ts";
import {
  ACCIONES_EVALUACION,
  MOTIVO_RECHAZO_MAX,
  revisarPiiEvaluacion,
  esquemaEvaluacion,
  type AccionEvaluacion,
  type Evaluacion,
} from "./evaluacion.ts";

export const ETIQUETA_ACCION_EVALUACION: Record<AccionEvaluacion, string> = {
  evaluar: "Evaluar factibilidad",
  programar: "Programar traslado",
  rechazar: "Rechazar solicitud",
};

// Etiquetas de los nueve estados de la solicitud; en la interfaz nunca se muestra el nombre técnico.
export const ETIQUETA_ESTADO_SOLICITUD: Record<EstadoSolicitud, string> = {
  registrada: "Registrada",
  en_gestion_cama: "En gestión de cama",
  programada: "Programada",
  despachada: "Despachada",
  en_curso: "En curso",
  entregada: "Entregada",
  cerrada: "Cerrada",
  rechazada: "Rechazada",
  suspendida: "Suspendida",
};

export function etiquetaEstadoSolicitud(estado: string): string {
  return ETIQUETA_ESTADO_SOLICITUD[estado as EstadoSolicitud] ?? "Estado no disponible";
}

const MENSAJES_BASE: Record<string, string> = {
  sesion_requerida: "Inicie sesión para continuar.",
  rol_no_autorizado: "Su rol no permite realizar esta acción.",
  origen_invalido: "Verifique el origen de la solicitud.",
  datos_invalidos: "Verifique los datos ingresados.",
  posible_pii: "Use solo datos sintéticos en la observación.",
  solicitud_no_encontrada: "No se encontró la solicitud.",
  estado_invalido: "La solicitud ya no está disponible para esta acción.",
  accion_invalida: "Seleccione una acción disponible.",
  clave_no_evaluable: "Solo las solicitudes de cama se derivan a gestión de cama.",
  clave_no_programable: "La clave de la solicitud requiere gestión de cama.",
  programada_para_requerido: "Indique la fecha y hora de la programación.",
  programada_para_invalida: "Indique una fecha y hora válidas.",
  motivo_requerido: "Seleccione un motivo de rechazo.",
  motivo_rechazo_invalido: "Seleccione un motivo de rechazo válido.",
  motivo_no_aplica_a_clave: "Este motivo solo aplica a claves que requieren cama.",
  observacion_requerida: "Escriba una observación para este motivo.",
  servicio_no_notificado: "Confirme que el servicio solicitante fue notificado.",
  observacion_larga: `Reduzca la observación a ${MOTIVO_RECHAZO_MAX} caracteres como máximo.`,
  observacion_con_pii: "La observación contiene datos personales. Use solo datos sintéticos.",
  dato_invalido: "Verifique los datos ingresados.",
  error_interno: "No se pudo actualizar la solicitud. Intente nuevamente.",
};

export const MENSAJES_ERROR_EVALUACION: Record<string, string> = MENSAJES_BASE;

export function mensajeErrorEvaluacion(codigo: string): string | undefined {
  return Object.hasOwn(MENSAJES_ERROR_EVALUACION, codigo)
    ? MENSAJES_ERROR_EVALUACION[codigo]
    : undefined;
}

export interface ValoresEvaluacion {
  accion?: string;
  programadaPara?: string;
  motivoRechazoId?: number;
  servicioNotificado?: boolean;
  exigeObservacion?: boolean;
  observacion?: string;
}

export type ErroresEvaluacion = Partial<Record<keyof ValoresEvaluacion, string>>;

export type ResultadoPayloadEvaluacion =
  | { ok: true; datos: Evaluacion }
  | { ok: false; errores: ErroresEvaluacion };

const CAMPOS: readonly (keyof ValoresEvaluacion)[] = [
  "accion",
  "programadaPara",
  "motivoRechazoId",
  "servicioNotificado",
  "observacion",
];

// `datetime-local` entrega «2026-10-20T15:00» sin zona; se envía el instante con desfase (D-55).
function aIsoConDesfase(valor: string): string {
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? valor : fecha.toISOString();
}

/** Una fecha vacía o inválida no genera el aviso de CU-06; solo una fecha anterior a `ahora`. */
export function esFechaPasada(valor: string, ahora: Date): boolean {
  const fecha = new Date(valor);
  return !Number.isNaN(fecha.getTime()) && fecha.getTime() < ahora.getTime();
}

function mensajeCampo(mensaje: string): string {
  return mensajeErrorEvaluacion(mensaje) ?? "Verifique el dato ingresado.";
}

/** Arma el payload de la acción elegida y devuelve errores por campo para la isla. */
export function construirPayloadEvaluacion(
  valores: ValoresEvaluacion,
  solicitudId: string,
): ResultadoPayloadEvaluacion {
  // El discriminante inválido de Zod trae un mensaje en inglés: se decide aquí, en el dominio.
  if (!(ACCIONES_EVALUACION as readonly string[]).includes(valores.accion ?? "")) {
    return { ok: false, errores: { accion: MENSAJES_ERROR_EVALUACION.accion_invalida } };
  }

  const accion = valores.accion as AccionEvaluacion;
  const base = { solicitudId, accion };
  const candidato =
    accion === "programar"
      ? { ...base, programadaPara: aIsoConDesfase(valores.programadaPara ?? "") }
      : accion === "rechazar"
        ? {
            ...base,
            motivoRechazoId: valores.motivoRechazoId,
            servicioNotificado: valores.servicioNotificado,
            observacion: valores.observacion,
          }
        : base;

  const validacion = esquemaEvaluacion.safeParse(candidato);
  const errores: ErroresEvaluacion = {};
  if (accion === "rechazar" && valores.exigeObservacion && !valores.observacion?.trim()) {
    errores.observacion = MENSAJES_ERROR_EVALUACION.observacion_requerida;
  }

  if (validacion.success) {
    return Object.keys(errores).length > 0
      ? { ok: false, errores }
      : { ok: true, datos: validacion.data };
  }

  for (const issue of validacion.error.issues) {
    const campo = String(issue.path[0] ?? "");
    if (CAMPOS.includes(campo as keyof ValoresEvaluacion) && !(campo in errores)) {
      errores[campo as keyof ValoresEvaluacion] = mensajeCampo(issue.message);
    }
  }
  return { ok: false, errores };
}

/** Lo que la isla hace antes de enviar: payload, PII o errores por campo (D-42). */
export type ResultadoEnvioEvaluacion =
  | { tipo: "exito"; datos: Evaluacion }
  | { tipo: "pii" }
  | { tipo: "datos"; errores: ErroresEvaluacion };

/**
 * Une el armado del payload con la revisión de PII, para que una observación con apariencia de RUN
 * o nombre no salga del navegador (D-42). El endpoint repite la revisión antes de guardar.
 */
export function prepararEnvioEvaluacion(
  valores: ValoresEvaluacion,
  solicitudId: string,
): ResultadoEnvioEvaluacion {
  const payload = construirPayloadEvaluacion(valores, solicitudId);
  if (!payload.ok) return { tipo: "datos", errores: payload.errores };

  const observacion = payload.datos.accion === "rechazar" ? payload.datos.observacion : null;
  if (revisarPiiEvaluacion({ observacion }).length > 0) return { tipo: "pii" };

  return { tipo: "exito", datos: payload.datos };
}
