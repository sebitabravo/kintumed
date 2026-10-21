import { createBrowserClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function leerVariablePublica(nombre: "PUBLIC_SUPABASE_URL" | "PUBLIC_SUPABASE_ANON_KEY"): string {
  const valor =
    (typeof import.meta !== "undefined" && import.meta.env?.[nombre]) ||
    (typeof process !== "undefined" && process.env?.[nombre]) ||
    "";
  if (!valor) {
    throw new Error(`Falta la variable de entorno ${nombre}; ver docs/configuracion-entornos.md.`);
  }
  return valor;
}

export function obtenerConfiguracionSupabase(): { url: string; anonKey: string } {
  return {
    url: leerVariablePublica("PUBLIC_SUPABASE_URL"),
    anonKey: leerVariablePublica("PUBLIC_SUPABASE_ANON_KEY"),
  };
}

export function crearClienteBrowser(
  supabaseUrl?: string,
  supabaseAnonKey?: string,
): SupabaseClient {
  const config = obtenerConfiguracionSupabase();
  const url = supabaseUrl || config.url;
  const anonKey = supabaseAnonKey || config.anonKey;

  return createBrowserClient(url, anonKey);
}

export function crearClienteRealtime(
  supabaseUrl?: string,
  supabaseAnonKey?: string,
): SupabaseClient {
  const config = obtenerConfiguracionSupabase();
  const url = supabaseUrl || config.url;
  const anonKey = supabaseAnonKey || config.anonKey;

  // La cookie HttpOnly no es legible desde la isla: el token llega por /api/auth/token y se
  // mantiene solo en memoria (D-37). Nunca se persiste en localStorage.
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
