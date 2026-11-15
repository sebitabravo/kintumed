import { z } from "zod";
import { detectarPii } from "../solicitud/pii.ts";

// RF-37 y Tabla 56 (Informe 2): el incidente lleva descripción, con validación anti-RUT y anti-nombre.
// Mismo límite que el CHECK `incidente_descripcion_largo` (200).
export const esquemaIncidenteSync = z
  .object({
    tipoIncidenteId: z
      .number({ error: "Tipo de incidente debe ser un número." })
      .int({ error: "Tipo de incidente debe ser un número entero." })
      .min(1, { error: "Tipo de incidente debe estar entre 1 y 32767." })
      .max(32767, { error: "Tipo de incidente debe estar entre 1 y 32767." }),
    impideContinuar: z.boolean({ error: "Indicar si impide continuar." }),
    descripcion: z
      .string({ error: "La descripción debe ser texto." })
      .trim()
      .min(1, { error: "Describa el incidente." })
      .max(200, { error: "La descripción no puede superar 200 caracteres." })
      .superRefine((valor, ctx) => {
        if (detectarPii({ descripcion: valor }, { nombresSinMarcadorEn: ["descripcion"] }).length > 0) {
          ctx.addIssue({
            code: "custom",
            message: "La descripción no debe incluir RUN ni nombres de personas.",
          });
        }
      }),
  })
  .strict();

export type IncidenteSync = z.infer<typeof esquemaIncidenteSync>;
