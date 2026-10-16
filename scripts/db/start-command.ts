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
  return {
    command: "pnpm",
    args: ["exec", "supabase", "start", "-x", EXCLUDED_SERVICES.join(",")],
    env: { ...env, SUPABASE_DB_MIGRATIONS_ENABLED: "false" },
    // En Windows pnpm es un shim .cmd y spawn sin shell falla con ENOENT.
    shell: platform === "win32",
  };
}
