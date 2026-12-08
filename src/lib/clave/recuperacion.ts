import { z } from "zod";
import { dentroDeBytesBcrypt, LARGO_MINIMO_CLAVE } from "./politica";

export const esquemaSolicitudRecuperacion = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
}).strict();

export const esquemaConfirmacionRecuperacion = z.object({
  accion: z.literal("confirmar"),
  token_hash: z.string().min(1).max(512),
}).strict();

export const esquemaNuevaClave = z.object({
  claveNueva: z
    .string({ error: "datos_invalidos" })
    .min(LARGO_MINIMO_CLAVE, { error: "clave_corta" })
    .refine(dentroDeBytesBcrypt, { error: "clave_larga" }),
  confirmacion: z.string({ error: "datos_invalidos" }),
}).strict().superRefine((valor, ctx) => {
  if (valor.confirmacion !== valor.claveNueva) {
    ctx.addIssue({ code: "custom", message: "confirmacion_distinta", path: ["confirmacion"] });
  }
});
