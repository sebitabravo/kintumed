import { ATTEMPT_RESULTS, REQUEST_STATES } from "../../db/enums.ts";
import { esquemaIntentoCama, type IntentoCama } from "./intento";

type EstadoSolicitud = (typeof REQUEST_STATES)[number];
type ResultadoIntento = (typeof ATTEMPT_RESULTS)[number];

const ETIQUETAS_ESTADO_CONOCIDAS: Partial<Record<EstadoSolicitud, string>> = {
  en_gestion_cama: "En gestión de cama",
  programada: "Programada",
  suspendida: "Suspendida",
};

export const ETIQUETA_ESTADO: Record<EstadoSolicitud, string> = Object.fromEntries(
  REQUEST_STATES.map((estado) => [estado, ETIQUETAS_ESTADO_CONOCIDAS[estado] ?? "Estado no disponible"]),
) as Record<EstadoSolicitud, string>;

export const ETIQUETA_RESULTADO: Record<ResultadoIntento, string> = {
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  sin_respuesta: "Sin respuesta",
};

const MENSAJES_ERROR_CAMA_BASE: Record<string, string> = {
  sesion_requerida: "Inicie sesión para continuar.",
  rol_no_autorizado: "Su rol no permite realizar esta acción.",
  origen_invalido: "Verifique el origen de la solicitud.",
  datos_invalidos: "Verifique los datos ingresados.",
  posible_pii: "Use solo datos sintéticos en los campos del intento.",
  solicitud_no_encontrada: "No se encontró la solicitud.",
  estado_invalido: "La solicitud ya no está disponible para esta acción.",
  clave_no_requiere_cama: "La clave de traslado no requiere gestión de cama.",
  resultado_invalido: "Seleccione un resultado válido.",
  receptor_requerido: "Ingrese el cargo del receptor.",
  receptor_no_aplica: "Quite el cargo del receptor cuando no hubo respuesta.",
  servicio_requerido: "Ingrese el servicio, sala y cama de destino.",
  servicio_no_aplica: "Quite el servicio, sala y cama cuando el intento no fue aceptado.",
  sin_intentos: "Registre al menos un intento antes de continuar.",
  dato_invalido: "Verifique los datos ingresados.",
  conflicto: "La solicitud cambió. Actualice la página e intente nuevamente.",
  error_interno: "No se pudo registrar. Intente nuevamente.",
};

export const MENSAJES_ERROR_CAMA: Record<string, string> = new Proxy(MENSAJES_ERROR_CAMA_BASE, {
  get: (mensajes, codigo: string) =>
    typeof codigo === "string" ? mensajes[codigo] ?? "No se pudo registrar. Intente nuevamente." : undefined,
});

export interface ValoresIntentoCama {
  recintoId?: string;
  resultado?: string;
  receptorCargo?: string;
  servicioSalaCama?: string;
}

export type ErroresIntentoCama = Partial<Record<keyof ValoresIntentoCama, string>>;

export type ResultadoPayloadIntento =
  | { ok: true; datos: IntentoCama }
  | { ok: false; errores: ErroresIntentoCama };

// Los mensajes de Zod no son códigos de la API: ante un campo vacío o fuera de rango se explica qué corregir.
const MENSAJE_CAMPO: Record<keyof ValoresIntentoCama, string> = {
  recintoId: "Seleccione un recinto.",
  resultado: "Seleccione un resultado.",
  receptorCargo: "Verifique el cargo del receptor.",
  servicioSalaCama: "Verifique el servicio, sala y cama.",
};

const mensajeCampo = (mensaje: string, campo: keyof ValoresIntentoCama): string =>
  MENSAJES_ERROR_CAMA_BASE[mensaje] ?? MENSAJE_CAMPO[campo];

export function construirPayloadIntento(
  valores: ValoresIntentoCama,
  solicitudId: string,
): ResultadoPayloadIntento {
  const candidato = {
    solicitudId,
    recintoId: Number(valores.recintoId),
    resultado: valores.resultado,
    receptorCargo: valores.receptorCargo ?? "",
    servicioSalaCama: valores.servicioSalaCama ?? "",
  };
  const validacion = esquemaIntentoCama.safeParse(candidato);

  if (validacion.success) return { ok: true, datos: validacion.data };

  const errores: ErroresIntentoCama = {};
  for (const issue of validacion.error.issues) {
    const campo = String(issue.path[0] ?? "");
    if (["recintoId", "resultado", "receptorCargo", "servicioSalaCama"].includes(campo) && !(campo in errores)) {
      const clave = campo as keyof ValoresIntentoCama;
      errores[clave] = mensajeCampo(issue.message, clave);
    }
  }
  return { ok: false, errores };
}

export function etiquetaEstado(estado: EstadoSolicitud | string): string {
  return ETIQUETA_ESTADO[estado as EstadoSolicitud] ?? "Estado no disponible";
}

export function camposVisiblesIntento(resultado: ResultadoIntento): {
  receptorCargo: boolean;
  servicioSalaCama: boolean;
} {
  return { receptorCargo: resultado !== "sin_respuesta", servicioSalaCama: resultado === "aceptada" };
}
