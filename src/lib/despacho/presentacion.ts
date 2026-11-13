// Presentación del despacho (CU-07, KIN-014): arma la tripulación del formulario y traduce los errores de la API a
// mensajes de interfaz, en usted y sin identificadores técnicos (DESIGN.md).
import { FUNCIONES_TRIPULACION } from "./despacho.ts";

export type FuncionTripulacion = (typeof FUNCIONES_TRIPULACION)[number];

export const ETIQUETA_FUNCION: Record<FuncionTripulacion, string> = {
  tango: "Tango (TENS)",
  charly: "Charly (conductor)",
  otro: "Otro funcionario",
};

export type FilaTripulacion = { usuarioId: string; funcion: FuncionTripulacion };

export type ResultadoTripulacion =
  | { ok: true; tripulacion: FilaTripulacion[] }
  | { ok: false; codigo: "tripulacion_requerida" | "tripulante_duplicado" | "dotacion_insuficiente" };

// CU-07 paso 4 y 4a: la dotación mínima incluye al menos un Tango y un Charly (D-69). La base vuelve a validar.
export function armarTripulacion(filas: readonly { usuarioId: string; funcion: FuncionTripulacion }[]): ResultadoTripulacion {
  const elegidas = filas.filter((fila) => fila.usuarioId !== "");
  if (elegidas.length === 0) return { ok: false, codigo: "tripulacion_requerida" };
  if (new Set(elegidas.map((fila) => fila.usuarioId)).size !== elegidas.length) {
    return { ok: false, codigo: "tripulante_duplicado" };
  }
  const funciones = new Set(elegidas.map((fila) => fila.funcion));
  if (!funciones.has("tango") || !funciones.has("charly")) return { ok: false, codigo: "dotacion_insuficiente" };
  return { ok: true, tripulacion: elegidas.map(({ usuarioId, funcion }) => ({ usuarioId, funcion })) };
}

const MENSAJES: Record<string, string> = {
  movil_requerido: "Elija un móvil para continuar.",
  tripulacion_requerida: "Elija al menos un funcionario de la tripulación.",
  tripulante_duplicado: "Un mismo funcionario no puede repetirse en la tripulación.",
  dotacion_insuficiente:
    "La tripulación no cumple la dotación mínima del tipo de móvil: agregue funcionarios hasta completarla, con al menos un Tango y un Charly.",
  tripulante_invalido: "Uno de los funcionarios elegidos no está activo en tripulación. Elija otro.",
  movil_no_disponible: "Otro usuario despachó ese móvil hace un momento. Elija otro móvil.",
  movil_no_vigente: "Ese móvil ya no está vigente. Elija otro móvil.",
  base_no_vigente: "La base de ese móvil no está vigente. Elija otro móvil.",
  tipo_movil_insuficiente: "Ese móvil no alcanza el tipo requerido por la solicitud. Elija otro móvil.",
  programacion_requerida: "La solicitud no tiene fecha de programación. Fíjela antes de asignar el móvil.",
  estado_invalido: "La solicitud ya no está programada. Recargue la página para ver su estado actual.",
  solicitud_no_encontrada: "No se encontró la solicitud. Vuelva a la bandeja.",
  movil_no_encontrado: "No se encontró ese móvil. Recargue la página.",
  rol_no_autorizado: "Su cuenta no puede despachar traslados.",
  sesion_requerida: "Su sesión venció. Vuelva a iniciar sesión.",
  error_interno: "No se pudo completar el despacho. Intente nuevamente.",
};

export function mensajeErrorDespacho(codigo: string): string {
  return MENSAJES[codigo] ?? MENSAJES.error_interno;
}
