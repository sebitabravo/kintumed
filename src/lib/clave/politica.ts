import { z } from "zod";

// supabase/config.toml: minimum_password_length = 12. El proyecto alojado puede exigir más: GoTrue rechaza y se informa.
export const LARGO_MINIMO_CLAVE = 12;
// bcrypt, que usa GoTrue, ignora cada byte después de 72.
export const LARGO_MAXIMO_CLAVE = 72;

const codificadorUtf8 = new TextEncoder();
export const dentroDeBytesBcrypt = (valor: string): boolean =>
  codificadorUtf8.encode(valor).length <= LARGO_MAXIMO_CLAVE;

export const CODIGO_MISMA_CLAVE = "misma_clave";
export const CODIGO_CONFIRMACION_DISTINTA = "confirmacion_distinta";

export const esquemaCambioClave = z
  .object({
    claveActual: z
      .string({ error: "datos_invalidos" })
      .min(1, { error: "datos_invalidos" })
      .refine(dentroDeBytesBcrypt, { error: "clave_actual_incorrecta" }),
    claveNueva: z
      .string({ error: "datos_invalidos" })
      .min(LARGO_MINIMO_CLAVE, { error: "clave_corta" })
      .refine(dentroDeBytesBcrypt, { error: "clave_larga" }),
    confirmacion: z.string({ error: "datos_invalidos" }),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (valor.confirmacion !== valor.claveNueva) {
      ctx.addIssue({ code: "custom", message: CODIGO_CONFIRMACION_DISTINTA, path: ["confirmacion"] });
    }
    if (valor.claveNueva === valor.claveActual) {
      ctx.addIssue({ code: "custom", message: CODIGO_MISMA_CLAVE, path: ["claveNueva"] });
    }
  });
