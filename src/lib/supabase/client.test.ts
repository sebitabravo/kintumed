import { describe, expect, it, vi } from "vitest";
import type { AstroCookies } from "astro";
import { crearClienteBrowser, obtenerConfiguracionSupabase } from "./client";
import {
  crearClienteServidor,
  crearClienteServer,
  crearOpcionesCookies,
} from "./server";

type CookiesAdapter = Pick<AstroCookies, "get" | "set" | "delete">;

describe("obtenerConfiguracionSupabase", () => {
  it("retorna una URL y anonKey por defecto cuando no hay variables de entorno", () => {
    const config = obtenerConfiguracionSupabase();
    expect(config.url).toBeDefined();
    expect(config.anonKey).toBeDefined();
    expect(config.url.length).toBeGreaterThan(0);
    expect(config.anonKey.length).toBeGreaterThan(0);
  });
});

describe("crearClienteBrowser", () => {
  it("crea una instancia de cliente Supabase con la configuración pública o fallback", () => {
    const cliente = crearClienteBrowser();
    expect(cliente).toBeDefined();
    expect(cliente.auth).toBeDefined();
    expect(typeof cliente.auth.signInWithPassword).toBe("function");
  });

  it("permite especificar url y anonKey personalizadas opcionales", () => {
    const customUrl = "https://custom-project.supabase.co";
    const customKey = "custom-anon-key-12345";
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

  it("exporta crearClienteServer como alias de crearClienteServidor", () => {
    expect(crearClienteServer).toBe(crearClienteServidor);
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
