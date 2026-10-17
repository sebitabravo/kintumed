import { describe, expect, it } from "vitest";
import { esUrlLocal, exigirUrlLocal, resolverDatabaseUrl, type ResultadoPnpm, type RunnerPnpm } from "./entorno";

const URL_REMOTA = "postgresql://u:<clave>@db.abc.supabase.co:5432/postgres";
const URL_LOCAL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const runner = (parcial: Partial<ResultadoPnpm> = {}): RunnerPnpm => {
  return () => ({
    status: 0,
    stdout: JSON.stringify({ DB_URL: URL_LOCAL }),
    invocado: true,
    ...parcial,
  });
};

describe("resolverDatabaseUrl", () => {
  it("lee el DB_URL del stack local", () => {
    expect(resolverDatabaseUrl(runner())).toBe(URL_LOCAL);
  });

  it("ignora un DATABASE_URL del entorno que no es el del stack local", () => {
    // AGENTS.md manda usar el DB_URL de `supabase status -o json`; una URL local ajena no vale,
    // porque podría ser otro Postgres de la máquina.
    process.env.DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5555/otra_base";
    try {
      expect(resolverDatabaseUrl(runner())).toBe(URL_LOCAL);
    } finally {
      delete process.env.DATABASE_URL;
    }
  });

  it("avisa que no pudo invocar pnpm, en vez de culpar al stack", () => {
    const mensaje = mensajeDe(() => resolverDatabaseUrl(runner({ invocado: false, status: null, stdout: "" })));
    expect(mensaje).toMatch(/No se pudo invocar `pnpm`/);
    expect(mensaje).not.toMatch(/no está disponible/);
  });

  it("avisa que el stack no está arriba cuando pnpm corre y falla", () => {
    expect(() => resolverDatabaseUrl(runner({ status: 1, stdout: "" }))).toThrow(
      /Supabase local no está disponible/,
    );
  });

  it("avisa que el estado no traía DB_URL", () => {
    expect(() => resolverDatabaseUrl(runner({ stdout: "{}" }))).toThrow(/DB_URL/);
  });

  it("avisa que el estado no era JSON, sin imprimir credenciales", () => {
    expect(() => resolverDatabaseUrl(runner({ stdout: "no soy json" }))).toThrow(/JSON/);
  });
});

describe("guarda de base local", () => {
  it("acepta solo la base local", () => {
    expect(esUrlLocal(URL_LOCAL)).toBe(true);
    expect(esUrlLocal("postgresql://postgres:postgres@localhost:54322/postgres")).toBe(true);
    expect(esUrlLocal(URL_REMOTA)).toBe(false);
    expect(esUrlLocal("no-es-una-url")).toBe(false);
  });

  it("exige la base local también fuera de la semilla, con el mismo aviso", () => {
    expect(exigirUrlLocal(URL_LOCAL)).toBe(URL_LOCAL);
    const mensaje = mensajeDe(() => exigirUrlLocal(URL_REMOTA));

    expect(mensaje).toMatch(/solo corre contra la base local/);
    expect(mensaje).toMatch(/db\.abc\.supabase\.co/);
    expect(mensaje).not.toContain("<clave>");
  });

  it("se niega a seguir si el stack no es una base local", () => {
    const remoto = runner({ stdout: JSON.stringify({ DB_URL: URL_REMOTA }) });
    const mensaje = mensajeDe(() => resolverDatabaseUrl(remoto));

    expect(mensaje).toMatch(/db\.abc\.supabase\.co/);
    expect(mensaje).not.toContain("<clave>");
  });
});

function mensajeDe(accion: () => unknown): string {
  try {
    accion();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("la acción debía lanzar");
}
