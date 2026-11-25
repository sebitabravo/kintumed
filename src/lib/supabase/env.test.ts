import { afterEach, describe, expect, it, vi } from "vitest";
import { crearClienteAdmin } from "./admin";
import { crearClienteServidor } from "./server";
import { leerClaveServiceRole, leerUrlBaseDatos, leerUrlBaseDatosMigracion } from "../env";

const URL_LOCAL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const URL_POOL = "postgresql://postgres:postgres@127.0.0.1:6543/postgres";
const URL_DIRECTA = "postgresql://postgres:postgres@127.0.0.1:5432/postgres";
const SERVICE_ROLE = "<service-role-de-prueba>";

afterEach(() => {
  vi.unstubAllEnvs();
});

function sinConexion(): void {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("POSTGRES_URL", "");
  vi.stubEnv("POSTGRES_URL_NON_POOLING", "");
}

describe("leerUrlBaseDatos", () => {
  it("usa DATABASE_URL aunque POSTGRES_URL también esté definido", () => {
    vi.stubEnv("DATABASE_URL", URL_LOCAL);
    vi.stubEnv("POSTGRES_URL", URL_POOL);
    expect(leerUrlBaseDatos()).toBe(URL_LOCAL);
  });

  it("usa POSTGRES_URL si falta DATABASE_URL", () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("POSTGRES_URL", URL_POOL);
    expect(leerUrlBaseDatos()).toBe(URL_POOL);
  });

  it("falla nombrando ambos orígenes si no hay cadena de conexión", () => {
    sinConexion();
    expect(() => leerUrlBaseDatos()).toThrow(
      "Falta la variable de entorno DATABASE_URL o POSTGRES_URL; ver docs/configuracion-entornos.md.",
    );
  });

  it("en el navegador no intenta el respaldo de la base", () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("POSTGRES_URL", URL_POOL);
    const ambito = globalThis as { window?: unknown };
    const anterior = ambito.window;
    ambito.window = {};
    try {
      expect(() => leerUrlBaseDatos()).toThrow(
        "La cadena de conexión solo se lee en el servidor; ver docs/configuracion-entornos.md.",
      );
    } finally {
      if (anterior === undefined) delete ambito.window;
      else ambito.window = anterior;
    }
  });
});

describe("leerUrlBaseDatosMigracion", () => {
  it("usa DATABASE_URL aunque exista la conexión directa de Vercel", () => {
    vi.stubEnv("DATABASE_URL", URL_LOCAL);
    vi.stubEnv("POSTGRES_URL_NON_POOLING", URL_DIRECTA);
    expect(leerUrlBaseDatosMigracion()).toBe(URL_LOCAL);
  });

  it("usa POSTGRES_URL_NON_POOLING si falta DATABASE_URL", () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("POSTGRES_URL_NON_POOLING", URL_DIRECTA);
    expect(leerUrlBaseDatosMigracion()).toBe(URL_DIRECTA);
  });

  it("no usa el pooler como conexión de migración", () => {
    sinConexion();
    vi.stubEnv("POSTGRES_URL", URL_POOL);
    expect(() => leerUrlBaseDatosMigracion()).toThrow("POSTGRES_URL_NON_POOLING");
  });

  it("falla nombrando ambos orígenes si no hay conexión directa", () => {
    sinConexion();
    expect(() => leerUrlBaseDatosMigracion()).toThrow(
      "Falta la variable de entorno DATABASE_URL o POSTGRES_URL_NON_POOLING; ver docs/configuracion-entornos.md.",
    );
  });
});

describe("leerClaveServiceRole", () => {
  it("sigue exigiendo SUPABASE_SERVICE_ROLE_KEY y no acepta otro nombre", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", SERVICE_ROLE);
    expect(() => leerClaveServiceRole()).toThrow(
      "Falta la variable de entorno SUPABASE_SERVICE_ROLE_KEY; ver docs/configuracion-entornos.md.",
    );
  });

  it("devuelve la clave cuando el nombre local está definido", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_ROLE);
    expect(leerClaveServiceRole()).toBe(SERVICE_ROLE);
  });

  it("en el navegador no lee la service role", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_ROLE);
    const ambito = globalThis as { window?: unknown };
    const anterior = ambito.window;
    ambito.window = {};
    try {
      expect(() => leerClaveServiceRole()).toThrow(
        "SUPABASE_SERVICE_ROLE_KEY solo se lee en el servidor; ver docs/configuracion-entornos.md.",
      );
    } finally {
      if (anterior === undefined) delete ambito.window;
      else ambito.window = anterior;
    }
  });
});

describe("arrancar con los nombres de Vercel", () => {
  it("crea el cliente de servidor sin los nombres PUBLIC_", () => {
    vi.stubEnv("PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("SUPABASE_ANON_KEY", "<anon-de-vercel>");
    const cliente = crearClienteServidor({
      request: new Request("http://localhost:4321/consola"),
      cookies: { set: vi.fn() },
      cabeceras: new Headers(),
    });
    expect(typeof cliente.auth.getUser).toBe("function");
  });

  it("crea el cliente admin con SUPABASE_URL y la service role de siempre", () => {
    vi.stubEnv("PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("SUPABASE_ANON_KEY", "<anon-de-vercel>");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_ROLE);
    const cliente = crearClienteAdmin();
    expect(typeof cliente.from).toBe("function");
  });

  it("sigue fallando igual si falta la service role", () => {
    vi.stubEnv("PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("PUBLIC_SUPABASE_ANON_KEY", "<anon-key-de-prueba>");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(() => crearClienteAdmin()).toThrow(
      "Falta la variable de entorno SUPABASE_SERVICE_ROLE_KEY; ver docs/configuracion-entornos.md.",
    );
  });
});
