import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResultadoAcceso } from "@/lib/login";

export type AccionAuditada = "login" | "login_bloqueado";

export interface EntradaAuditoria {
  usuarioId: string | null;
  accion: AccionAuditada;
  recurso: string;
  resultado: ResultadoAcceso;
  ip: string | null;
  userAgent: string | null;
  ocurridoEn: Date;
}

// Escribe en auditoria_acceso (Tabla 62). Requiere el cliente service_role: RLS niega escritura al cliente.
export async function registrarAcceso(admin: SupabaseClient, entrada: EntradaAuditoria): Promise<void> {
  const { error } = await admin.from("auditoria_acceso").insert({
    usuario_id: entrada.usuarioId,
    accion: entrada.accion,
    recurso: entrada.recurso,
    resultado: entrada.resultado,
    ip: entrada.ip,
    user_agent: entrada.userAgent,
    ocurrido_en: entrada.ocurridoEn.toISOString(),
  });
  if (error) {
    throw new Error(`No se pudo registrar el acceso en auditoria_acceso: ${error.message}`);
  }
}
