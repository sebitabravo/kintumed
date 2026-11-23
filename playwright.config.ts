// E2E de gestión de cama (KIN-009, CP-03). Requiere el stack local de Supabase en Docker.
// Las credenciales salen de `supabase status` solo en memoria: no se escriben en disco ni en la salida.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { comandoSpawn } from "./scripts/plataforma";

interface EstadoLocal {
  API_URL: string;
  ANON_KEY: string;
  SERVICE_ROLE_KEY: string;
  DB_URL: string;
}

const statusSpawn = comandoSpawn("pnpm", ["exec", "supabase", "status", "-o", "json"]);
const estado = JSON.parse(
  execFileSync(statusSpawn.command, statusSpawn.args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    shell: statusSpawn.shell,
  }),
) as EstadoLocal;

// Clave HMAC de la bitácora de login (AGENTS: requerida para autenticar). Aleatoria en cada corrida.
const entornoApp = {
  PUBLIC_SUPABASE_URL: estado.API_URL,
  PUBLIC_SUPABASE_ANON_KEY: estado.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: estado.SERVICE_ROLE_KEY,
  DATABASE_URL: estado.DB_URL,
  AUDIT_HMAC_KEY: randomBytes(32).toString("hex"),
};
Object.assign(process.env, entornoApp);

const PUERTO = 4331;

// Flake de CI en KIN-016 (issue #124): solo este test tiene un reintento, y solo en CI. Quitar al confirmar la causa.
const FLAKE_KIN016_RECARGA = /al volver la red, la pestaña vencida recarga/;

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PUERTO}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", grepInvert: FLAKE_KIN016_RECARGA, use: { ...devices["Desktop Chrome"] } },
    {
      name: "chromium-flake-kin016",
      grep: FLAKE_KIN016_RECARGA,
      retries: process.env.CI ? 1 : 0,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "movil",
      testMatch: /matriz-roles\.spec\.ts$/,
      use: { ...devices["Pixel 5"] },
    },
    {
      name: "accesibilidad-360",
      testMatch: /accesibilidad-kin032\.spec\.ts$/,
      use: { ...devices["Pixel 5"], viewport: { width: 360, height: 800 } },
    },
  ],
  webServer: {
    // Servidor en proceso (ver scripts/e2e/servidor-dev.mjs). Puerto propio y sin reutilizar: otro servidor
    // en 4321 no es esta app y no debe responder las pruebas.
    command: "node scripts/e2e/servidor-dev.mjs",
    url: `http://127.0.0.1:${PUERTO}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { ...process.env, ...entornoApp, E2E_PUERTO: String(PUERTO) } as Record<string, string>,
  },
});
