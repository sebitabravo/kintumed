import { createServerClient, parseCookieHeader, type CookieMethodsServer } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AstroCookies } from "astro";
import { obtenerConfiguracionSupabase } from "./client";

// Sin window: la URL y la clave anon aceptan el respaldo de Vercel si falta el nombre PUBLIC_.

export interface EntornoCookies {
  request: Request;
  cookies: Pick<AstroCookies, "set">;
  // Cabeceras que @supabase/ssr exige en la respuesta al escribir la sesión (anticaché); las aplica el middleware.
  cabeceras: Headers;
}

type MetodosCookies = Required<Pick<CookieMethodsServer, "getAll" | "setAll">>;

export function esProduccion(): boolean {
  if (typeof import.meta !== "undefined" && import.meta.env?.PROD) {
    return true;
  }
  if (typeof process !== "undefined" && process.env?.NODE_ENV === "production") {
    return true;
  }
  return false;
}

// getAll/setAll: get/set/remove están deprecados en @supabase/ssr y pierden refrescos de sesión.
export function crearOpcionesCookies({ request, cookies, cabeceras }: EntornoCookies): MetodosCookies {
  return {
    getAll() {
      return parseCookieHeader(request.headers.get("cookie") ?? "");
    },
    setAll(cookiesToSet, headers) {
      for (const { name, value, options } of cookiesToSet) {
        cookies.set(name, value, {
          ...options,
          httpOnly: true,
          secure: esProduccion(),
          sameSite: "lax",
          path: options?.path ?? "/",
        });
      }
      for (const [nombre, valor] of Object.entries(headers ?? {})) {
        cabeceras.set(nombre, valor);
      }
    },
  };
}

export function crearClienteServidor(entorno: EntornoCookies): SupabaseClient {
  const { url, anonKey } = obtenerConfiguracionSupabase();
  return createServerClient(url, anonKey, { cookies: crearOpcionesCookies(entorno) });
}
