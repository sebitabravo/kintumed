import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_INTENTOS_FALLIDOS, type ResultadoAcceso } from "@/lib/login";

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

// Resultados de login de una cuenta desde `desde`, el más reciente primero; bastan los últimos N.
export async function resultadosRecientesLogin(
  admin: SupabaseClient,
  recurso: string,
  desde: Date,
): Promise<ResultadoAcceso[]> {
  const { data, error } = await admin
    .from("auditoria_acceso")
    .select("resultado")
    .eq("accion", "login")
    .eq("recurso", recurso)
    .gte("ocurrido_en", desde.toISOString())
    .order("ocurrido_en", { ascending: false })
    .limit(MAX_INTENTOS_FALLIDOS);
  if (error) {
    throw new Error(`No se pudo consultar auditoria_acceso: ${error.message}`);
  }
  return (data ?? []).map((fila) => fila.resultado as ResultadoAcceso);
}
