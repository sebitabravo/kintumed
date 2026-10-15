import { spawnSync } from "node:child_process";

const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]", "::1", "host.docker.internal"]);

export type ResultadoPnpm = { status: number | null; stdout: string; invocado: boolean };
export type RunnerPnpm = (comando: string, args: string[]) => ResultadoPnpm;
export type OpcionesPnpm = { comando: string; shell: boolean };

// En Windows `pnpm` es un shim, no un ejecutable: sin shell, `pnpm` da ENOENT y `pnpm.cmd` da EINVAL
// (archivo batch). Con shell, cmd.exe lo resuelve por PATHEXT igual que al escribirlo en la terminal.
// Es el mismo motivo del bloqueo de `tests/integration/_bootstrap.ts`.
export function opcionesPnpm(plataforma: NodeJS.Platform = process.platform): OpcionesPnpm {
  return { comando: "pnpm", shell: plataforma === "win32" };
}

const runnerPorDefecto: RunnerPnpm = (comando, args) => {
  const resultado = spawnSync(comando, args, { encoding: "utf8", shell: opcionesPnpm().shell });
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
  const { comando } = opcionesPnpm();
  const resultado = runner(comando, ["exec", "supabase", "status", "-o", "json"]);

  if (!resultado.invocado) {
    throw new Error(
      `No se pudo invocar \`${comando}\` para consultar el estado de Supabase local. ` +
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

export function resolverDatabaseUrl(runner: RunnerPnpm = runnerPorDefecto): string {
  const url = urlDeSupabaseStatus(runner);

  if (!esUrlLocal(url)) {
    throw new Error(
      "La semilla solo corre contra la base local de Supabase. El stack reporta " +
        `${hostDe(url)}: la base local se levanta con \`pnpm db:start\`.`,
    );
  }
  return url;
}
