import { z } from "zod";

// Rangos de los CHECK de `control_signos` (src/db/schema.ts). Si cambian, cambian en la migración y aquí.
// Los mensajes siguen DESIGN.md: causa y rango válido, en usted.
const rangoEntero = (etiqueta: string, min: number, max: number, sufijo = "") =>
  z
    .number({ error: `${etiqueta} debe ser un número.` })
    .int({ error: `${etiqueta} debe ser un número entero.` })
    .min(min, { error: `${etiqueta} debe estar entre ${min} y ${max}${sufijo}.` })
    .max(max, { error: `${etiqueta} debe estar entre ${min} y ${max}${sufijo}.` });

export const esquemaControlSignos = z
  .object({
    fc: rangoEntero("La frecuencia cardíaca", 20, 250, " lpm").optional(),
    sat: rangoEntero("La saturación SAT", 50, 100, " %").optional(),
    glasgow: rangoEntero("El puntaje Glasgow", 3, 15).optional(),
    // Rangos de plausibilidad, no umbrales clínicos: el rango de medición de monitores multiparamétricos
    // (presión 30–270 mmHg, FR 0–150/min) y de glucómetros (20–600 mg/dL). Fuera de ahí es error de captura.
    paSistolica: rangoEntero("La presión sistólica", 30, 270, " mmHg").optional(),
    paDiastolica: rangoEntero("La presión diastólica", 10, 245, " mmHg").optional(),
    fr: rangoEntero("La frecuencia respiratoria", 0, 150, " por minuto").optional(),
    hgt: rangoEntero("El valor de HGT", 20, 600, " mg/dL").optional(),
    temperatura: z
      .number({ error: "La temperatura debe ser un número." })
      .min(25, { error: "La temperatura debe estar entre 25 y 45 °C." })
      .max(45, { error: "La temperatura debe estar entre 25 y 45 °C." })
      .optional(),
  })
  .strict()
  .refine(
    ({ paSistolica, paDiastolica }) =>
      paSistolica === undefined || paDiastolica === undefined || paDiastolica <= paSistolica,
    { error: "La presión diastólica no puede superar la sistólica.", path: ["paDiastolica"] },
  );

export type ControlSignos = z.infer<typeof esquemaControlSignos>;
