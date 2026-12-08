import { createHmac } from "node:crypto";
import { z } from "zod";

// El código TOTP tiene seis dígitos; los espacios de los extremos se toleran al pegarlo.
export const esquemaCodigoSegundoFactor = z.object({
  codigo: z.string().trim().regex(/^\d{6}$/),
});

// Contador de bloqueo propio del segundo factor: un login correcto no lo reinicia.
export function claveSegundoFactor(usuarioId: string, claveHmac: string): string {
  return `mfa:${createHmac("sha256", claveHmac).update(usuarioId).digest("hex")}`;
}

// Contador propio para solicitudes de recuperación: evita abuso de correo sin bloquear el login con clave.
export function claveRecuperacion(correo: string, claveHmac: string): string {
  return `recuperacion:${createHmac("sha256", claveHmac).update(correo.trim().toLowerCase()).digest("hex")}`;
}
