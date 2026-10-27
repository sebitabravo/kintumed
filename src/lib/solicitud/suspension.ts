import { z } from "zod";
import { idCatalogo } from "./alta.ts";
import { detectarPii, type HallazgoPii } from "./pii.ts";

export const OBSERVACION_SUSPENSION_MAX = 300;
export const OBSERVACION_REPROGRAMACION_MAX = 2000;

const observacion = (maximo: number) => z.string().trim().max(maximo).nullish().transform((valor) => valor || null);

export const esquemaSuspension = z.object({
  solicitudId: z.uuid(),
  motivoSuspensionId: idCatalogo,
  observacion: observacion(OBSERVACION_SUSPENSION_MAX),
}).strict();

export const esquemaReprogramacion = z.object({
  origenId: z.uuid(),
  observacion: observacion(OBSERVACION_REPROGRAMACION_MAX),
}).strict();

export type Suspension = z.infer<typeof esquemaSuspension>;
export type Reprogramacion = z.infer<typeof esquemaReprogramacion>;

export function revisarPiiSuspension(datos: { observacion?: string | null }): HallazgoPii[] {
  return detectarPii({ observacion: datos.observacion }, { nombresSinMarcadorEn: ["observacion"] });
}

const CODIGOS_VALIDACION = new Set([
  "motivo_requerido", "motivo_invalido", "observacion_invalida", "observacion_con_pii", "texto_con_pii",
  "sin_intentos", "catalogo_inactivo",
]);

export function traducirErrorSuspension(
  error: { code?: string; message?: string },
): { status: number; codigo: string } {
  if (error.code === "42501") return { status: 403, codigo: "rol_no_autorizado" };
  if (error.code === "P0002") return { status: 404, codigo: "solicitud_no_encontrada" };
  if (error.code === "P0001") {
    if (error.message === "estado_invalido" || error.message === "origen_ya_reprogramado") {
      return { status: 409, codigo: error.message };
    }
    return {
      status: 400,
      codigo: error.message && CODIGOS_VALIDACION.has(error.message) ? error.message : "dato_invalido",
    };
  }
  if (error.code === "23503" || error.code === "23514") return { status: 400, codigo: "dato_invalido" };
  return { status: 500, codigo: "error_interno" };
}
