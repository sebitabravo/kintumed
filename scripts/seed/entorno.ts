import { spawnSync } from "node:child_process";
import { comandoSpawn } from "../plataforma.ts";

const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]", "::1", "host.docker.internal"]);

export type ResultadoPnpm = { status: number | null; stdout: string; invocado: boolean };
export type RunnerPnpm = (comando: string, args: string[]) => ResultadoPnpm;

// El comando siempre es `pnpm`: en Windows lo resuelve cmd.exe por PATHEXT porque `pnpm` es un
// shim. La decisión de shell vive en `scripts/plataforma.ts`, compartida con la suite de integración.
export const COMANDO_PNPM = "pnpm";

const runnerPorDefecto: RunnerPnpm = (comando, args) => {
  const spawn = comandoSpawn(comando, args);
  const resultado = spawnSync(spawn.command, spawn.args, { encoding: "utf8", shell: spawn.shell });
  return {
    status: resultado.status,
    stdout: resultado.stdout ?? "",
    invocado: resultado.error === undefined,
  };
};

export function esUrlLocal(url: string): boolean {
  try {
    return HOSTS_LOCALES.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function hostDe(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "una URL inválida";
  }
}

function exigirDocker(): void {
  if (spawnSync("docker", ["info"], { stdio: "ignore" }).status !== 0) {
    throw new Error("Docker no está disponible. Inicia Docker u OrbStack antes de cargar la semilla.");
  }
}

function urlDeSupabaseStatus(runner: RunnerPnpm): string {
  const resultado = runner(COMANDO_PNPM, ["exec", "supabase", "status", "-o", "json"]);

  if (!resultado.invocado) {
    throw new Error(
      `No se pudo invocar \`${COMANDO_PNPM}\` para consultar el estado de Supabase local. ` +
        "Verifica que pnpm esté instalado y en el PATH.",
    );
  }
  if (resultado.status !== 0) {
    throw new Error("Supabase local no está disponible. Ejecuta `pnpm db:start` antes de cargar la semilla.");
  }

  let datos: Record<string, unknown>;
  try {
    datos = JSON.parse(resultado.stdout) as Record<string, unknown>;
  } catch {
    throw new Error("Supabase local no devolvió un estado JSON válido; no se imprimieron credenciales.");
  }

  const url = datos.DB_URL;
  if (typeof url !== "string" || url.length === 0) {
    throw new Error("El estado local de Supabase no incluye DB_URL; no se imprimieron credenciales.");
  }
  return url;
}

// Orden de AGENTS.md: Docker, stack local, y la URL desde `supabase status -o json` (nunca un .env
// versionado, nunca la URL de producción). El `DATABASE_URL` del entorno se ignora a propósito: una
// URL local ajena podría ser otro Postgres de la máquina.
// El chequeo de Docker vive aparte para que los tests unitarios no dependan de él.
export function exigirEntornoLocal(): string {
  exigirDocker();
  return resolverDatabaseUrl();
}

// La suite de integración la usa antes de cada DELETE: el teardown también toca el stack local.
export function exigirUrlLocal(url: string): string {
  if (!esUrlLocal(url)) {
    throw new Error(
      "La semilla solo corre contra la base local de Supabase. El stack reporta " +
        `${hostDe(url)}: la base local se levanta con \`pnpm db:start\`.`,
    );
  }
  return url;
}

export function resolverDatabaseUrl(runner: RunnerPnpm = runnerPorDefecto): string {
  return exigirUrlLocal(urlDeSupabaseStatus(runner));
}
