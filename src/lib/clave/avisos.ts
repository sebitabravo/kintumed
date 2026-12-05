// Mensajes de ?aviso= en /cuenta/clave. Los códigos llegan por URL: solo se muestran los conocidos.
import { MINUTOS_BLOQUEO } from "@/lib/login";

export const AVISOS_CAMBIO_CLAVE: Readonly<Record<string, string>> = {
  clave_actual_incorrecta: "La contraseña actual no coincide. Verifique e inténtelo nuevamente.",
  clave_bloqueada:
    `Demasiados intentos fallidos. Su cuenta quedó bloqueada temporalmente; intente en ${MINUTOS_BLOQUEO} minutos.`,
  clave_corta: "La contraseña nueva debe tener al menos 12 caracteres.",
  clave_larga: "La contraseña nueva no puede superar los 72 caracteres.",
  confirmacion_distinta: "La confirmación no coincide con la contraseña nueva.",
  misma_clave: "La contraseña nueva debe ser distinta de la actual.",
  clave_debil: "La contraseña nueva no cumple los requisitos del sistema. Elija otra.",
  clave_igual_anterior: "La contraseña nueva coincide con una anterior. Elija otra.",
  datos_invalidos: "Revise los datos del formulario.",
  cuerpo_demasiado_grande: "El formulario supera el tamaño permitido. Revise los datos e inténtelo nuevamente.",
  error_interno: "No se pudo cambiar la contraseña. Intente nuevamente.",
};

export function avisoCambioClave(codigo: string | null): string | undefined {
  return codigo !== null && Object.hasOwn(AVISOS_CAMBIO_CLAVE, codigo) ? AVISOS_CAMBIO_CLAVE[codigo] : undefined;
}
