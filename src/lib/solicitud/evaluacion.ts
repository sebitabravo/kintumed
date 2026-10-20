// Evaluación de la solicitud registrada (CU-03, CU-04, CU-06; KIN-010): la operadora deriva a
// gestión de cama, programa con fecha o rechaza con motivo. Dominio puro: sin framework ni base de
// datos (D-03). Las transiciones no se deciden aquí: `accionesDisponibles` consulta la máquina de
// `src/lib/estados.ts` y la base vuelve a validarlas en `validar_transicion_solicitud`.

import { z } from "zod";
import type { UserRole } from "../../db/enums.ts";
import { accionesPermitidas, transicionar } from "../estados.ts";
import type { EstadoSolicitud } from "../estados.ts";
import { detectarPii, type HallazgoPii } from "./pii.ts";

export const ACCIONES_EVALUACION = ["evaluar", "programar", "rechazar"] as const;
export type AccionEvaluacion = (typeof ACCIONES_EVALUACION)[number];

// La observación es texto libre y se acota para que el evento sea legible.
export const MOTIVO_RECHAZO_MAX = 200;

export const esquemaEvaluacion = z.discriminatedUnion("accion", [
  z.object({ solicitudId: z.uuid(), accion: z.literal("evaluar") }).strict(),
  z
    .object({
      solicitudId: z.uuid(),
      accion: z.literal("programar"),
      programadaPara: z
        .string()
        .trim()
        .min(1, "programada_para_requerido")
        .pipe(z.iso.datetime({ offset: true, message: "programada_para_invalida" })),
    })
    .strict(),
  z
    .object({
      solicitudId: z.uuid(),
      accion: z.literal("rechazar"),
      motivoRechazoId: z
        .number({
          error: (emision) => (emision.input === undefined ? "motivo_requerido" : "motivo_rechazo_invalido"),
        })
        .int("motivo_rechazo_invalido")
        .min(1, "motivo_rechazo_invalido"),
      servicioNotificado: z.literal(true, { error: "servicio_no_notificado" }),
      observacion: z.string().trim().max(MOTIVO_RECHAZO_MAX, "observacion_larga").optional(),
    })
    .strict(),
]);

export type Evaluacion = z.infer<typeof esquemaEvaluacion>;

/** Tabla 20 y CU-03/CU-04/CU-06: solo la operadora resuelve solicitudes y actualiza su estado. */
export function puedeEvaluarSolicitud(rol: UserRole): boolean {
  return rol === "operadora";
}

/**
 * La observación es texto libre: la isla corre esta revisión antes de enviar (D-42) y el endpoint la
 * repite antes de guardar, porque la RPC de `00026` está concedida a `authenticated`.
 */
export function revisarPiiEvaluacion(datos: { observacion?: string | null }): HallazgoPii[] {
  return detectarPii({ observacion: datos.observacion }, { nombresSinMarcadorEn: ["observacion"] });
}

// `rechazar` exige motivo, que es un dato que el formulario recoge, no un estado del agregado:
// para consultarla se simula el motivo informado. La guarda de verdad es la de la base.
const MOTIVO_INFORMADO = "Motivo informado por la operadora";

/** Acciones de evaluación que la máquina admite en ese estado con esa clave (CU-03, CU-04, CU-06). */
export function accionesDisponibles(
  estado: EstadoSolicitud | null,
  claveRequiereCama: boolean | null,
): AccionEvaluacion[] {
  if (estado === null || claveRequiereCama === null) return [];

  return accionesPermitidas(estado).filter((accion): accion is AccionEvaluacion => {
    if (!(ACCIONES_EVALUACION as readonly string[]).includes(accion)) return false;
    return transicionar(estado, accion, { claveRequiereCama, motivo: MOTIVO_INFORMADO }).ok;
  });
}

// Códigos que la RPC de `00026` lanza con P0001; cualquier otro mensaje es un dato inválido.
const CODIGOS_DATO = new Set([
  "accion_invalida",
  "clave_no_evaluable",
  "clave_no_programable",
  "programada_para_requerido",
  "programada_para_invalida",
  "motivo_requerido",
  "motivo_rechazo_invalido",
  "motivo_no_aplica_a_clave",
  "observacion_requerida",
  "servicio_no_notificado",
  "observacion_larga",
  "observacion_con_pii",
]);

export function traducirErrorEvaluacion(error: {
  code?: string;
  message?: string;
}): { status: number; codigo: string } {
  if (error.code === "42501") return { status: 403, codigo: "rol_no_autorizado" };
  if (error.code === "P0002") return { status: 404, codigo: "solicitud_no_encontrada" };
  if (error.code === "P0001") {
    // La transición ya no es posible o la máquina no la lista: no es un error de formulario.
    if (error.message === "estado_invalido" || error.message === "transicion_invalida") {
      return { status: 409, codigo: "estado_invalido" };
    }
    return {
      status: 422,
      codigo: error.message && CODIGOS_DATO.has(error.message) ? error.message : "dato_invalido",
    };
  }
  if (error.code === "23503" || error.code === "23514") return { status: 422, codigo: "dato_invalido" };
  return { status: 500, codigo: "error_interno" };
}
