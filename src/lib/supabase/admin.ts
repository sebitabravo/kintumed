import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { obtenerConfiguracionSupabase } from "./client";

// Cliente service_role: omite RLS. Solo se importa desde código de servidor (endpoints y middleware),
// nunca desde islas ni componentes que se envían al navegador (AGENTS.md, ADR-05).
export function crearClienteAdmin(config?: { url: string; serviceRoleKey: string }): SupabaseClient {
  const url = config?.url ?? obtenerConfiguracionSupabase().url;
  const serviceRoleKey = config?.serviceRoleKey ?? leerServiceRoleKey();
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function leerServiceRoleKey(): string {
  const valor =
    (typeof import.meta !== "undefined" && import.meta.env?.SUPABASE_SERVICE_ROLE_KEY) ||
    (typeof process !== "undefined" && process.env?.SUPABASE_SERVICE_ROLE_KEY) ||
    "";
  if (!valor) {
    throw new Error("Falta la variable de entorno SUPABASE_SERVICE_ROLE_KEY; ver docs/configuracion-entornos.md.");
  }
  return valor;
}
