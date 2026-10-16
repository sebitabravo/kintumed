// Mantiene los servicios excluidos para que el stack quepa en Docker de 4 GB; ver docs/configuracion-supabase.md.
import { comandoSpawn } from "../plataforma.ts";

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
  return {
    ...comandoSpawn("pnpm", [...SUPABASE_START_ARGV], platform),
    env: { ...env, SUPABASE_DB_MIGRATIONS_ENABLED: "false" },
  };
}
