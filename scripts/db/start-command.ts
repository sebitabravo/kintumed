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

const SERVICIOS_SIN_REALTIME = EXCLUDED_SERVICES.filter((servicio) => servicio !== "realtime");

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
  // El stack por defecto excluye Realtime para caber en Docker de 4 GB. Solo la verificación de la
  // bandeja (KIN-011) lo incluye explícitamente; no se cambia el default.
  const excluidos = env.KIN_INCLUDE_REALTIME === "1" ? SERVICIOS_SIN_REALTIME : EXCLUDED_SERVICES;
  const argv = ["exec", "supabase", "start", "-x", excluidos.join(",")];
  return {
    ...comandoSpawn("pnpm", argv, platform),
    env: { ...env, SUPABASE_DB_MIGRATIONS_ENABLED: "false" },
  };
}
