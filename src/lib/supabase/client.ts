import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_URL = "http://127.0.0.1:54321";
const DEFAULT_ANON_KEY = "test-anon-key-placeholder";

export function obtenerConfiguracionSupabase(): { url: string; anonKey: string } {
  const url =
    (typeof import.meta !== "undefined" && import.meta.env?.PUBLIC_SUPABASE_URL) ||
    (typeof process !== "undefined" && process.env?.PUBLIC_SUPABASE_URL) ||
    DEFAULT_URL;
  const anonKey =
    (typeof import.meta !== "undefined" && import.meta.env?.PUBLIC_SUPABASE_ANON_KEY) ||
    (typeof process !== "undefined" && process.env?.PUBLIC_SUPABASE_ANON_KEY) ||
    DEFAULT_ANON_KEY;

  return { url, anonKey };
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
