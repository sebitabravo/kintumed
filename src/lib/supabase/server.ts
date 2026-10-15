import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AstroCookies } from "astro";
import { obtenerConfiguracionSupabase } from "./client";

export function esProduccion(): boolean {
  if (typeof import.meta !== "undefined" && import.meta.env?.PROD) {
    return true;
  }
  if (typeof process !== "undefined" && process.env?.NODE_ENV === "production") {
    return true;
  }
  return false;
}

export function crearOpcionesCookies(
  cookies: Pick<AstroCookies, "get" | "set" | "delete">,
) {
  return {
    get(key: string) {
      return cookies.get(key)?.value;
    },
    set(key: string, value: string, options: CookieOptions) {
      cookies.set(key, value, {
        ...options,
        httpOnly: true,
        secure: esProduccion(),
        sameSite: "lax",
        path: options?.path ?? "/",
      });
    },
    remove(key: string, options: CookieOptions) {
      cookies.delete(key, {
        ...options,
        httpOnly: true,
        secure: esProduccion(),
        sameSite: "lax",
        path: options?.path ?? "/",
      });
    },
  };
}

export function crearClienteServidor(
  cookies: Pick<AstroCookies, "get" | "set" | "delete">,
  supabaseUrl?: string,
  supabaseAnonKey?: string,
): SupabaseClient {
  const config = obtenerConfiguracionSupabase();
  const url = supabaseUrl || config.url;
  const anonKey = supabaseAnonKey || config.anonKey;

  return createServerClient(url, anonKey, {
    cookies: crearOpcionesCookies(cookies),
  });
}

export const crearClienteServer = crearClienteServidor;
