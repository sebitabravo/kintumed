import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AstroCookies } from "astro";
import { crearClienteBrowser, crearClienteRealtime, obtenerConfiguracionSupabase } from "./client";
import { crearClienteServidor, crearOpcionesCookies } from "./server";

type CookiesAdapter = Pick<AstroCookies, "set">;

const URL_SINTETICA = "http://127.0.0.1:54321";
const ANON_SINTETICA = "<anon-key-de-prueba>";

beforeEach(() => {
  vi.stubEnv("PUBLIC_SUPABASE_URL", URL_SINTETICA);
  vi.stubEnv("PUBLIC_SUPABASE_ANON_KEY", ANON_SINTETICA);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("obtenerConfiguracionSupabase", () => {
  it("lee la URL y la clave anon desde las variables de entorno públicas", () => {
    expect(obtenerConfiguracionSupabase()).toEqual({ url: URL_SINTETICA, anonKey: ANON_SINTETICA });
  });

  it("falla con un mensaje explícito si falta PUBLIC_SUPABASE_URL en vez de usar un valor por defecto", () => {
    vi.stubEnv("PUBLIC_SUPABASE_URL", "");
    expect(() => obtenerConfiguracionSupabase()).toThrow("PUBLIC_SUPABASE_URL");
  });

  it("falla con un mensaje explícito si falta PUBLIC_SUPABASE_ANON_KEY en vez de usar un valor por defecto", () => {
    vi.stubEnv("PUBLIC_SUPABASE_ANON_KEY", "");
    expect(() => obtenerConfiguracionSupabase()).toThrow("PUBLIC_SUPABASE_ANON_KEY");
  });
});

describe("crearClienteBrowser", () => {
  it("crea una instancia de cliente Supabase con la configuración pública", () => {
    const cliente = crearClienteBrowser();
    expect(cliente).toBeDefined();
    expect(cliente.auth).toBeDefined();
    expect(typeof cliente.auth.signInWithPassword).toBe("function");
  });

  it("permite especificar url y anonKey personalizadas opcionales", () => {
    const customUrl = "https://custom-project.supabase.co";
    const customKey = "<anon-key-personalizada>";
    const cliente = crearClienteBrowser(customUrl, customKey);
    expect(cliente).toBeDefined();
    expect(cliente.auth).toBeDefined();
  });
});

function crearEntorno(cookieHeader?: string) {
  const headers = new Headers(cookieHeader ? { cookie: cookieHeader } : {});
  return {
    request: new Request("http://localhost:4321/consola", { headers }),
    cookies: { set: vi.fn() } satisfies CookiesAdapter,
    cabeceras: new Headers(),
  };
}

describe("crearClienteRealtime", () => {
  it("crea un cliente con sesión en memoria y sin persistencia local", () => {
    const cliente = crearClienteRealtime();
    expect(cliente.auth).toBeDefined();
    expect(cliente.realtime).toBeDefined();
    expect(typeof cliente.auth.setSession).toBe("function");
  });
});

describe("crearClienteServidor", () => {
  it("crea una instancia de cliente Supabase para SSR a partir de la petición", () => {
    const cliente = crearClienteServidor(crearEntorno("sb-test=valor"));
    expect(cliente).toBeDefined();
    expect(typeof cliente.auth.getUser).toBe("function");
  });
});

describe("crearOpcionesCookies (API getAll/setAll de @supabase/ssr)", () => {
  it("getAll lee todas las cookies desde la cabecera Cookie de la petición", () => {
    const adapter = crearOpcionesCookies(crearEntorno("sb-a=uno; sb-b=dos%20tres"));
    expect(adapter.getAll()).toEqual([
      { name: "sb-a", value: "uno" },
      { name: "sb-b", value: "dos tres" },
    ]);
  });

  it("getAll devuelve una lista vacía sin cabecera Cookie", () => {
    expect(crearOpcionesCookies(crearEntorno()).getAll()).toEqual([]);
  });

  it("setAll fija cada cookie con opciones seguras obligatorias (httpOnly, sameSite lax, path /)", () => {
    const entorno = crearEntorno();
    crearOpcionesCookies(entorno).setAll(
      [
        { name: "sb-token", value: "jwt", options: { maxAge: 3600, httpOnly: false, sameSite: "none" } },
        { name: "sb-token.1", value: "", options: { maxAge: 0, path: "/custom" } },
      ],
      {},
    );

    expect(entorno.cookies.set).toHaveBeenNthCalledWith(1, "sb-token", "jwt", {
      maxAge: 3600,
      httpOnly: true,
      secure: false, // en test no es PROD
      sameSite: "lax",
      path: "/",
    });
    expect(entorno.cookies.set).toHaveBeenNthCalledWith(2, "sb-token.1", "", {
      maxAge: 0,
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/custom",
    });
  });

  it("setAll reenvía las cabeceras anticaché que exige @supabase/ssr al escribir la sesión", () => {
    const entorno = crearEntorno();
    crearOpcionesCookies(entorno).setAll([], {
      "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
      Expires: "0",
      Pragma: "no-cache",
    });

    expect(entorno.cabeceras.get("cache-control")).toBe("private, no-cache, no-store, must-revalidate, max-age=0");
    expect(entorno.cabeceras.get("expires")).toBe("0");
    expect(entorno.cabeceras.get("pragma")).toBe("no-cache");
  });
});
