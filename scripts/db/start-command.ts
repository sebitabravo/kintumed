// Mantiene los servicios excluidos para que el stack quepa en Docker de 4 GB; ver docs/configuracion-supabase.md.
export const EXCLUDED_SERVICES = [
  "storage-api",
  "imgproxy",
  "studio",
  "edge-runtime",
  "logflare",
  "vector",
  "postgres-meta",
  "supavisor",
  "realtime",
] as const;

const SUPABASE_START_ARGV = ["exec", "supabase", "start", "-x", EXCLUDED_SERVICES.join(",")];

export type DbStartCommand = {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  shell: boolean;
};

export function buildDbStartCommand(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): DbStartCommand {
  // En Windows pnpm es un shim .cmd y spawn sin shell falla con ENOENT.
  const shell = platform === "win32";

  return {
    // Con shell, Node no escapa los args: los une con espacios y los pasa a cmd.exe entre
    // comillas (DEP0190). Por eso en Windows la línea completa viaja en `command`.
    command: shell ? `pnpm ${SUPABASE_START_ARGV.join(" ")}` : "pnpm",
    args: shell ? [] : [...SUPABASE_START_ARGV],
    env: { ...env, SUPABASE_DB_MIGRATIONS_ENABLED: "false" },
    shell,
  };
}
