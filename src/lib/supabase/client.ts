import { createBrowserClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { leerClaveAnonSupabase, leerUrlSupabase } from "../env";

// Islas y servidor. En el navegador solo entran PUBLIC_SUPABASE_URL y PUBLIC_SUPABASE_ANON_KEY
// (Astro las incluye en el build). El respaldo SUPABASE_URL / SUPABASE_ANON_KEY no se intenta en islas.
export function obtenerConfiguracionSupabase(): { url: string; anonKey: string } {
  return {
    url: leerUrlSupabase(),
    anonKey: leerClaveAnonSupabase(),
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

// Cliente anon que no guarda ni renueva sesión: lo que se autentique con él vive solo en memoria.
export function crearClienteSinSesion(supabaseUrl?: string, supabaseAnonKey?: string): SupabaseClient {
  const config = obtenerConfiguracionSupabase();
  return createClient(supabaseUrl || config.url, supabaseAnonKey || config.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

// La cookie HttpOnly no es legible desde la isla: el token llega por /api/auth/token y se
// mantiene solo en memoria (D-37). Nunca se persiste en localStorage.
export function crearClienteRealtime(supabaseUrl?: string, supabaseAnonKey?: string): SupabaseClient {
  return crearClienteSinSesion(supabaseUrl, supabaseAnonKey);
}
