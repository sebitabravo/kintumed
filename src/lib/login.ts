import { createHmac } from "node:crypto";
import { z } from "zod";

// Informe 2, Tabla 76 (CU-01): «5 intentos fallidos: bloqueo temporal». El informe no fija la duración;
// 15 minutos queda pendiente de confirmar (docs/TODO-de-la-IA.md).
export const MAX_INTENTOS_FALLIDOS = 5;
export const MINUTOS_BLOQUEO = 15;

export type ResultadoAcceso = "exito" | "rechazo";

export const esquemaLogin = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1),
});

export type DatosLogin = z.infer<typeof esquemaLogin>;

// La bitácora identifica la cuenta intentada sin guardar el correo en claro.
export function claveCuenta(email: string, claveHmac: string): string {
  const normalizado = email.trim().toLowerCase();
  return `cuenta:${createHmac("sha256", claveHmac).update(normalizado).digest("hex")}`;
}

export function fallosConsecutivos(resultadosRecientesPrimero: readonly ResultadoAcceso[]): number {
  const indiceExito = resultadosRecientesPrimero.indexOf("exito");
  return indiceExito === -1 ? resultadosRecientesPrimero.length : indiceExito;
}

export function estaBloqueada(resultadosRecientesPrimero: readonly ResultadoAcceso[]): boolean {
  return fallosConsecutivos(resultadosRecientesPrimero) >= MAX_INTENTOS_FALLIDOS;
}

export function inicioVentanaBloqueo(ahora: Date): Date {
  return new Date(ahora.getTime() - MINUTOS_BLOQUEO * 60_000);
}
