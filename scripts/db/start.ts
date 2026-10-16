import { spawnSync } from "node:child_process";
import { buildDbStartCommand } from "./start-command.ts";

const { command, args, env, shell } = buildDbStartCommand(process.platform, process.env);
const result = spawnSync(command, args, { stdio: "inherit", env, shell });

if (result.error) {
  console.error(`No se pudo iniciar Supabase: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
