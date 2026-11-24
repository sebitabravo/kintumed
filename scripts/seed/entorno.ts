import { spawnSync } from "node:child_process";
import type { PoolConfig } from "pg";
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

export function exigirEntornoRemoto(env = process.env): PoolConfig & { host: string } {
  if (env.KIN_SEED_CONFIRMAR !== "si") {
    throw new Error("La semilla remota requiere KIN_SEED_CONFIRMAR=si.");
  }
  const url = URL.parse(env.DATABASE_URL ?? "");
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) {
    throw new Error("Configura DATABASE_URL con la URI PostgreSQL directa de staging.");
  }

  const host = url.hostname.toLowerCase();
  // Un host de Supavisor puede servir varios proyectos; el host directo identifica a uno solo.
  if (!/^db\.[a-z0-9]+\.supabase\.co$/.test(host)) {
    throw new Error("La semilla remota solo admite el host directo de Supabase; no admite poolers.");
  }
  const allowed = (env.KIN_SEED_HOSTS_PERMITIDOS ?? "").split(",").map((entry) => entry.trim().toLowerCase());
  if (!allowed.includes(host)) {
    throw new Error(`Host ${host} no autorizado en KIN_SEED_HOSTS_PERMITIDOS. Nunca uses producción.`);
  }

  // Pasar campos explícitos evita que el driver interprete parámetros de la URI como otro destino.
  try {
    const user = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    if (!user || !password || /\p{Cc}/u.test(user + password) || url.pathname !== "/postgres" ||
        (url.port !== "" && url.port !== "5432") || url.href.includes("#") ||
        !["", "?sslmode=require", "?sslmode=verify-full"].includes(url.search)) {
      throw new Error();
    }
    return { host, port: 5432, user, password, database: "postgres", ssl: { rejectUnauthorized: true } };
  } catch {
    throw new Error("DATABASE_URL debe usar la base postgres, puerto 5432 y ningún parámetro salvo sslmode seguro.");
  }
}
