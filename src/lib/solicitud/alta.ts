// Alta de solicitud (CU-02): esquema compartido por el endpoint y la isla, guarda de rol e
// intérprete de la respuesta. Dominio puro: sin framework ni base de datos (D-03).

import { z } from "zod";
import type { UserRole } from "../../db/enums.ts";
import { detectarPii, type HallazgoPii, type HallazgoPiiPublico } from "./pii.ts";

export { resumirHallazgosPii } from "./pii.ts";
export type { HallazgoPiiPublico } from "./pii.ts";

// smallint: el mismo límite de las columnas de catálogo del esquema (D-17).
export const idCatalogo = z.number().int().min(1).max(32767);

// Replica el CHECK `^PAC-[0-9]+$` y el largo 12 de `paciente` en `src/db/schema.ts`.
export const CODIGO_PACIENTE = /^PAC-[0-9]+$/;
export const MAX_DIAS_ESPERA = 32767;
export const MAX_EDAD_PACIENTE = 32767;

export const esquemaAltaSolicitud = z.object({
  claveId: idCatalogo,
  viaIngresoId: idCatalogo,
  servicioOrigenId: idCatalogo,
  destinoSolicitadoId: idCatalogo,
  tipoMovilReqId: idCatalogo,
  pacienteCodigo: z.string().trim().max(12).regex(CODIGO_PACIENTE, "Código sintético inválido (PAC-0000)"),
  edad: z.number().int().min(0).max(MAX_EDAD_PACIENTE).nullish(),
  prevision: z.string().trim().max(20).transform((valor) => valor || null).nullish(),
  solicitanteCargo: z.string().trim().max(60).transform((valor) => valor || null).nullish(),
  diasEspera: z.number().int().min(0).max(MAX_DIAS_ESPERA).nullish(),
  registroDiferido: z.boolean().default(false),
  salaCamaOrigen: z
    .string()
    .trim()
    .max(20)
    .nullish()
    .transform((valor) => valor || null),
  observaciones: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform((valor) => valor || null),
  // SP 1.1: requerimientos y condiciones del catálogo (18 ítems). Sin repetidos; la base verifica vigencia.
  requerimientoIds: z
    .array(idCatalogo)
    .max(18)
    .refine((ids) => new Set(ids).size === ids.length, "Requerimientos repetidos")
    .default([]),
}).strict();

export type AltaSolicitud = z.infer<typeof esquemaAltaSolicitud>;

/** Tabla 20 y CU-02: solo la operadora crea solicitudes. La función de BD lo vuelve a exigir (D-44). */
export function puedeRegistrarSolicitud(rol: UserRole): boolean {
  return rol === "operadora";
}

/** Misma revisión en cliente y servidor (mismos esquemas): campos de texto libre del alta (D-42). */
export function revisarPiiAlta(datos: {
  salaCamaOrigen?: string | null;
  observaciones?: string | null;
  solicitanteCargo?: string | null;
  prevision?: string | null;
}): HallazgoPii[] {
  // Las observaciones son texto libre: también marcan nombres sin marcador (D-57). La sala es una etiqueta.
  return [
    ...detectarPii({ observaciones: datos.observaciones }, { nombresSinMarcadorEn: ["observaciones"] }),
    ...detectarPii({ salaCamaOrigen: datos.salaCamaOrigen }),
    ...detectarPii({ solicitanteCargo: datos.solicitanteCargo }, { nombresSinMarcadorEn: ["solicitanteCargo"] }),
    ...detectarPii({ prevision: datos.prevision }, { nombresSinMarcadorEn: ["prevision"] }),
  ];
}

export type RespuestaAlta = {
  estado: number;
  cuerpo: unknown;
  redirigidoALogin?: boolean;
};

export type ResultadoEnvioAlta =
  | { tipo: "exito"; id: string; folio: number }
  | { tipo: "pii"; hallazgos: HallazgoPiiPublico[] }
  | { tipo: "error"; mensaje: string };

const MENSAJE_GENERICO = "No se pudo registrar la solicitud. Intente nuevamente.";

export const MENSAJES_ERROR: Record<string, string> = {
  datos_invalidos: "Revise los datos del formulario.",
  dato_invalido: "Algún dato no es válido o ya no está vigente.",
  rol_no_autorizado: "Su rol no puede registrar solicitudes.",
  sesion_requerida: "La sesión expiró; vuelva a iniciar sesión.",
  origen_invalido: "La solicitud fue rechazada por seguridad; vuelva a intentarlo.",
  operacion_en_conflicto: "El alta original ya se registró con otros datos. Consulte su folio en la bandeja.",
  error_interno: MENSAJE_GENERICO,
};

const esquemaHallazgos = z.array(
  z.object({ campo: z.string(), tipo: z.enum(["run", "nombre"]) }),
);

/** Traduce la respuesta del endpoint al estado que muestra la isla. Solo decide, no toca la red. */
export function interpretarRespuestaAlta(respuesta: RespuestaAlta): ResultadoEnvioAlta {
  if (respuesta.redirigidoALogin) {
    return { tipo: "error", mensaje: MENSAJES_ERROR.sesion_requerida ?? MENSAJE_GENERICO };
  }

  const registro = (respuesta.cuerpo ?? {}) as Record<string, unknown>;

  if (
    respuesta.estado === 201 &&
    registro.ok === true &&
    typeof registro.id === "string" &&
    typeof registro.folio === "number"
  ) {
    // El `id` abre el detalle; el folio identifica la solicitud en la bandeja (KIN-011).
    return { tipo: "exito", id: registro.id, folio: registro.folio };
  }

  if (respuesta.estado === 422 && registro.error === "posible_pii") {
    const hallazgos = esquemaHallazgos.safeParse(registro.hallazgos);
    return { tipo: "pii", hallazgos: hallazgos.success ? hallazgos.data : [] };
  }

  const codigo = typeof registro.error === "string" ? registro.error : "";
  return { tipo: "error", mensaje: MENSAJES_ERROR[codigo] ?? MENSAJE_GENERICO };
}
