import { describe, expect, it } from "vitest";
import {
  esUrlLocal,
  opcionesPnpm,
  resolverDatabaseUrl,
  type ResultadoPnpm,
  type RunnerPnpm,
} from "./entorno";

const URL_REMOTA = "postgresql://u:clave-secreta@db.abc.supabase.co:5432/postgres";
const URL_LOCAL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const runner = (parcial: Partial<ResultadoPnpm> = {}): RunnerPnpm => {
  return () => ({
    status: 0,
    stdout: JSON.stringify({ DB_URL: URL_LOCAL }),
    invocado: true,
    ...parcial,
  });
};

describe("opcionesPnpm", () => {
  it("pide shell solo en Windows, porque ahí el shim no es ejecutable", () => {
    // Medido en Windows: sin shell `pnpm` da ENOENT y `pnpm.cmd` da EINVAL (archivo batch).
    expect(opcionesPnpm("win32")).toEqual({ comando: "pnpm", shell: true });
    expect(opcionesPnpm("linux")).toEqual({ comando: "pnpm", shell: false });
    expect(opcionesPnpm("darwin")).toEqual({ comando: "pnpm", shell: false });
  });
});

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

  it("se niega a seguir si el stack no es una base local", () => {
    const remoto = runner({ stdout: JSON.stringify({ DB_URL: URL_REMOTA }) });
    const mensaje = mensajeDe(() => resolverDatabaseUrl(remoto));

    expect(mensaje).toMatch(/db\.abc\.supabase\.co/);
    expect(mensaje).not.toContain("clave-secreta");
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
