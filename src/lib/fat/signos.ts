import { z } from "zod";

// Rangos de los CHECK de `control_signos` (src/db/schema.ts). Si cambian, cambian en la migración y aquí.
const rangoEntero = (etiqueta: string, min: number, max: number) =>
  z
    .number({ error: `${etiqueta} debe ser un número.` })
    .int({ error: `${etiqueta} debe ser un número entero.` })
    .min(min, { error: `${etiqueta} debe estar entre ${min} y ${max}.` })
    .max(max, { error: `${etiqueta} debe estar entre ${min} y ${max}.` });

// Sin rango clínico inventado: solo el tope de smallint de la columna.
const enteroSmallint = (etiqueta: string) => rangoEntero(etiqueta, 0, 32767);

export const esquemaControlSignos = z
  .object({
    fc: rangoEntero("FC", 20, 250).optional(),
    sat: rangoEntero("SAT", 50, 100).optional(),
    glasgow: rangoEntero("Glasgow", 3, 15).optional(),
    paSistolica: enteroSmallint("PA sistólica").optional(),
    paDiastolica: enteroSmallint("PA diastólica").optional(),
    fr: enteroSmallint("FR").optional(),
    hgt: enteroSmallint("HGT").optional(),
    temperatura: z
      .number({ error: "Temperatura debe ser un número." })
      .min(0, { error: "Temperatura debe estar entre 0 y 99,9." })
      .max(99.9, { error: "Temperatura debe estar entre 0 y 99,9." })
      .optional(),
  })
  .strict();

export type ControlSignos = z.infer<typeof esquemaControlSignos>;
