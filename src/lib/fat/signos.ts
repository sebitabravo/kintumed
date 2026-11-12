import { z } from "zod";

// Rangos de los CHECK de `control_signos` (src/db/schema.ts). Si cambian, cambian en la migración y aquí.
// Los mensajes siguen DESIGN.md: causa y rango válido, en usted.
const rangoEntero = (etiqueta: string, min: number, max: number, sufijo = "") =>
  z
    .number({ error: `${etiqueta} debe ser un número.` })
    .int({ error: `${etiqueta} debe ser un número entero.` })
    .min(min, { error: `${etiqueta} debe estar entre ${min} y ${max}${sufijo}.` })
    .max(max, { error: `${etiqueta} debe estar entre ${min} y ${max}${sufijo}.` });

// Sin rango clínico inventado: solo el tope de smallint de la columna.
const enteroSmallint = (etiqueta: string) => rangoEntero(etiqueta, 0, 32767);

export const esquemaControlSignos = z
  .object({
    fc: rangoEntero("La frecuencia cardíaca", 20, 250, " lpm").optional(),
    sat: rangoEntero("La saturación SAT", 50, 100, " %").optional(),
    glasgow: rangoEntero("El puntaje Glasgow", 3, 15).optional(),
    paSistolica: enteroSmallint("La presión sistólica").optional(),
    paDiastolica: enteroSmallint("La presión diastólica").optional(),
    fr: enteroSmallint("La frecuencia respiratoria").optional(),
    hgt: enteroSmallint("El valor de HGT").optional(),
    temperatura: z
      .number({ error: "La temperatura debe ser un número." })
      .min(0, { error: "La temperatura debe estar entre 0 y 99,9 °C." })
      .max(99.9, { error: "La temperatura debe estar entre 0 y 99,9 °C." })
      .optional(),
  })
  .strict();

export type ControlSignos = z.infer<typeof esquemaControlSignos>;
