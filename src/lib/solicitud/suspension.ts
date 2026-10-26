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
