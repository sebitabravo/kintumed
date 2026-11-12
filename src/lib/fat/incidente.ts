import { z } from "zod";

// Sin texto libre: el sync no acepta `descripcion` (contrato de KIN-018). Por eso `.strict()`.
export const esquemaIncidenteSync = z
  .object({
    tipoIncidenteId: z
      .number({ error: "Tipo de incidente debe ser un número." })
      .int({ error: "Tipo de incidente debe ser un número entero." })
      .min(1, { error: "Tipo de incidente debe estar entre 1 y 32767." })
      .max(32767, { error: "Tipo de incidente debe estar entre 1 y 32767." }),
    impideContinuar: z.boolean({ error: "Indicar si impide continuar." }),
  })
  .strict();

export type IncidenteSync = z.infer<typeof esquemaIncidenteSync>;
