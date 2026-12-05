import type { SupabaseClient } from "@supabase/supabase-js";
import type { SesionUsuario } from "@/lib/auth";
import { claveCuenta, type ResultadoAcceso } from "@/lib/login";
import { registrarAcceso } from "@/lib/supabase/auditoria";

export type AccionSegundoFactor = "mfa_verificar" | "mfa_alta" | "mfa_baja";

export interface EntradaAuditoriaMfa {
  usuario: SesionUsuario;
  accion: AccionSegundoFactor;
  resultado: ResultadoAcceso;
  contexto: { ip: string | null; userAgent: string | null };
}

export function leerClaveHmacAuditoria(): string {
  return (
    (typeof import.meta !== "undefined" && import.meta.env?.AUDIT_HMAC_KEY) ||
    (typeof process !== "undefined" && process.env?.AUDIT_HMAC_KEY) ||
    ""
  );
}

// Status 0 es Auth sin conexión; 5xx también es indisponibilidad. Cualquier otro error es un código erróneo.
export function authNoDisponible(error: { status?: number } | null | undefined): boolean {
  if (!error) return false;
  return error.status === 0 || (error.status ?? 0) >= 500;
}

// La cuenta se identifica con el mismo HMAC que el login: la bitácora nunca guarda el correo en claro.
export async function auditarSegundoFactor(admin: SupabaseClient, entrada: EntradaAuditoriaMfa): Promise<boolean> {
  const claveHmac = leerClaveHmacAuditoria();
  if (!claveHmac) {
    console.error("[auth/mfa] falta la variable de entorno AUDIT_HMAC_KEY");
    return false;
  }
  try {
    await registrarAcceso(admin, {
      usuarioId: entrada.usuario.id,
      accion: entrada.accion,
      recurso: claveCuenta(entrada.usuario.email ?? entrada.usuario.id, claveHmac),
      resultado: entrada.resultado,
      ip: entrada.contexto.ip,
      userAgent: entrada.contexto.userAgent,
      ocurridoEn: new Date(),
    });
    return true;
  } catch (error) {
    console.error("[auth/mfa] auditoria_acceso no disponible", error);
    return false;
  }
}
