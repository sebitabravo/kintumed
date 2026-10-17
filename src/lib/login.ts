import { createHmac } from "node:crypto";
import { z } from "zod";

// Informe 2, Tabla 76 (CU-01): 5 intentos fallidos bloquean 15 minutos (D-38, confirmado por el dueño).
export const MAX_INTENTOS_FALLIDOS = 5;
export const MINUTOS_BLOQUEO = 15;

export type ResultadoAcceso = "exito" | "rechazo";

export const esquemaLogin = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1),
});

// La bitácora identifica la cuenta intentada sin guardar el correo en claro.
export function claveCuenta(email: string, claveHmac: string): string {
  const normalizado = email.trim().toLowerCase();
  return `cuenta:${createHmac("sha256", claveHmac).update(normalizado).digest("hex")}`;
}
