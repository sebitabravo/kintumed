import { z } from "zod";

// Cuerpo de error de la API de solicitud; `looseObject` para no descartar campos futuros del backend.
const esquemaCuerpoError = z.looseObject({ error: z.string().optional() });

// Ante un cuerpo que no cumple la forma (o no es JSON) devuelve undefined y el llamador cae en su error interno.
export function codigoErrorCuerpo(cuerpo: unknown): string | undefined {
  const parseo = esquemaCuerpoError.safeParse(cuerpo);
  return parseo.success ? parseo.data.error : undefined;
}
