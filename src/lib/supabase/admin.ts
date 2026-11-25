import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { leerClaveServiceRole } from "../env";
import { obtenerConfiguracionSupabase } from "./client";

// Cliente service_role: omite RLS. Solo se importa desde código de servidor (endpoints y middleware),
// nunca desde islas ni componentes que se envían al navegador (AGENTS.md, ADR-05).
// La URL usa la resolución de servidor (PUBLIC_SUPABASE_URL o, si falta, SUPABASE_URL).
export function crearClienteAdmin(config?: { url: string; serviceRoleKey: string }): SupabaseClient {
  const url = config?.url ?? obtenerConfiguracionSupabase().url;
  const serviceRoleKey = config?.serviceRoleKey ?? leerClaveServiceRole();
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
