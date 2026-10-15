import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AstroCookies } from "astro";
import { crearClienteBrowser, obtenerConfiguracionSupabase } from "./client";
import { crearClienteServidor, crearOpcionesCookies } from "./server";

type CookiesAdapter = Pick<AstroCookies, "get" | "set" | "delete">;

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

describe("crearClienteServidor", () => {
  it("crea una instancia de cliente Supabase para SSR utilizando AstroCookies", () => {
    const mockCookies: CookiesAdapter = {
      get: vi.fn().mockReturnValue({ value: "test-cookie-value" }),
      set: vi.fn(),
      delete: vi.fn(),
    };

    const cliente = crearClienteServidor(mockCookies);
    expect(cliente).toBeDefined();
    expect(cliente.auth).toBeDefined();
    expect(typeof cliente.auth.getUser).toBe("function");
  });
});

describe("crearOpcionesCookies", () => {
  it("obtiene el valor de la cookie extrayendo .value", () => {
    const mockCookies: CookiesAdapter = {
      get: vi.fn((key: string) =>
        key === "mi-cookie"
          ? {
              value: "mi-valor",
              json: () => ({}),
              number: () => 0,
              boolean: () => true,
            }
          : undefined,
      ),
      set: vi.fn(),
      delete: vi.fn(),
    };

    const adapter = crearOpcionesCookies(mockCookies);
    expect(adapter.get("mi-cookie")).toBe("mi-valor");
    expect(adapter.get("inexistente")).toBeUndefined();
    expect(mockCookies.get).toHaveBeenCalledWith("mi-cookie");
  });

  it("aplica opciones seguras obligatorias al fijar una cookie (httpOnly, sameSite lax, path /)", () => {
    const mockCookies: CookiesAdapter = {
      get: vi.fn(),
      set: vi.fn(),
      delete: vi.fn(),
    };

    const adapter = crearOpcionesCookies(mockCookies);
    adapter.set("auth-token", "jwt-token-123", { maxAge: 3600 });

    expect(mockCookies.set).toHaveBeenCalledTimes(1);
    expect(mockCookies.set).toHaveBeenCalledWith("auth-token", "jwt-token-123", {
      maxAge: 3600,
      httpOnly: true,
      secure: false, // en test no es PROD
      sameSite: "lax",
      path: "/",
    });
  });

  it("elimina la cookie delegando en cookies.delete con opciones seguras (httpOnly, sameSite lax, path /)", () => {
    const mockCookies: CookiesAdapter = {
      get: vi.fn(),
      set: vi.fn(),
      delete: vi.fn(),
    };

    const adapter = crearOpcionesCookies(mockCookies);
    adapter.remove("auth-token", {});

    expect(mockCookies.delete).toHaveBeenCalledTimes(1);
    expect(mockCookies.delete).toHaveBeenCalledWith("auth-token", {
      httpOnly: true,
      secure: false, // en test no es PROD
      sameSite: "lax",
      path: "/",
    });
  });

  it("elimina la cookie respetando un path personalizado si es proporcionado", () => {
    const mockCookies: CookiesAdapter = {
      get: vi.fn(),
      set: vi.fn(),
      delete: vi.fn(),
    };

    const adapter = crearOpcionesCookies(mockCookies);
    adapter.remove("auth-token", { path: "/custom" });

    expect(mockCookies.delete).toHaveBeenCalledWith("auth-token", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/custom",
    });
  });
});
