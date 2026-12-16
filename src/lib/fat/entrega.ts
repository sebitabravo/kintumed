import { z } from "zod";
import { detectarPii } from "../solicitud/pii.ts";

// Mismos límites que los CHECK de `entrega_paciente` (80 y 60 caracteres) y que `recinto_id` (smallint).
const textoReceptor = (etiqueta: string, largo: number) =>
  z
    .string({ error: `${etiqueta} debe ser texto.` })
    .trim()
    .min(1, { error: `Ingrese ${etiqueta.toLowerCase()} del receptor.` })
    .max(largo, { error: `${etiqueta} del receptor no puede superar ${largo} caracteres.` });

// Entrega (P-1, D-105): el cargo admite filtro PII completo; el nombre solo filtro de RUN (D-14).
export const esquemaEntregaSync = z
  .object({
    recintoId: z
      .number({ error: "Seleccione el recinto de entrega." })
      .int({ error: "Seleccione el recinto de entrega." })
      .min(1, { error: "Seleccione el recinto de entrega." })
      .max(32767, { error: "Seleccione el recinto de entrega." }),
    receptorNombre: textoReceptor("Nombre", 80).superRefine((valor, ctx) => {
      if (detectarPii({ receptorNombre: valor }).length > 0) {
        ctx.addIssue({ code: "custom", message: "El nombre no debe incluir RUN." });
      }
    }),
    receptorCargo: textoReceptor("Cargo", 60).superRefine((valor, ctx) => {
      const hallazgos = detectarPii({ receptorCargo: valor }, { nombresSinMarcadorEn: ["receptorCargo"] });
      if (hallazgos.length > 0) {
        ctx.addIssue({ code: "custom", message: "El cargo no debe incluir nombres de personas ni RUN." });
      }
    }),
    conforme: z.boolean({ error: "Indique si el receptor conforma la entrega." }),
    // CU-20 3a: «no conforme» exige observación; con conformidad es opcional. Mismo límite que el CHECK (200).
    observacion: z
      .string({ error: "La observación debe ser texto." })
      .trim()
      .max(200, { error: "La observación no puede superar 200 caracteres." })
      .superRefine((valor, ctx) => {
        if (valor !== "" && detectarPii({ observacion: valor }, { nombresSinMarcadorEn: ["observacion"] }).length > 0) {
          ctx.addIssue({ code: "custom", message: "La observación no debe incluir nombres de personas ni RUN." });
        }
      })
      .transform((valor) => (valor === "" ? undefined : valor))
      .optional(),
  })
  .strict()
  .superRefine((entrega, ctx) => {
    if (!entrega.conforme && !entrega.observacion) {
      ctx.addIssue({
        code: "custom",
        path: ["observacion"],
        message: "Indique por qué el receptor no conforma la entrega.",
      });
    }
  });

export type EntregaSync = z.infer<typeof esquemaEntregaSync>;
