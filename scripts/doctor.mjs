import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Diagnóstico de solo lectura del entorno local (AGENTS.md: Docker, Supabase, Node, pnpm, artefactos).
// Nunca lee ni imprime valores de `.env`.

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let fallos = 0;

function registrar(estado, titulo, detalle = "") {
  const prefijo = estado === "OK" ? "[OK]  " : estado === "WARN" ? "[WARN]" : "[FAIL]";
  console.log(`${prefijo} ${titulo}${detalle ? ` — ${detalle}` : ""}`);
  if (estado === "FAIL") fallos += 1;
}

function ejecutar(cmd, args) {
  return execFileSync(cmd, args, { cwd: raiz, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

// 1. Node y pnpm
const pkg = JSON.parse(readFileSync(path.join(raiz, "package.json"), "utf8"));
const nvmrc = existsSync(path.join(raiz, ".nvmrc")) ? readFileSync(path.join(raiz, ".nvmrc"), "utf8").trim() : "";
const nodeVersion = process.version.replace(/^v/, "");
if (nodeVersion.startsWith("22.")) {
  registrar("OK", "Node.js", `v${nodeVersion} (esperado .nvmrc ${nvmrc || "22.x"})`);
} else {
  registrar("WARN", "Node.js", `v${nodeVersion} activo; CI/engines fija ${pkg.engines?.node ?? ">=22"} (.nvmrc=${nvmrc})`);
}

try {
  const pnpmVersion = ejecutar("pnpm", ["-v"]);
  const esperada = String(pkg.packageManager ?? "").replace(/^pnpm@/, "");
  registrar(pnpmVersion === esperada ? "OK" : "WARN", "pnpm", `v${pnpmVersion} (packageManager: ${esperada})`);
} catch {
  registrar("FAIL", "pnpm", "no encontrado en PATH");
}

// 2. Docker y Supabase local
let dockerOk = false;
try {
  ejecutar("docker", ["info", "--format", "{{.ServerVersion}}"]);
  dockerOk = true;
  registrar("OK", "Docker", "daemon activo");
} catch {
  registrar("FAIL", "Docker", "no responde; inicie Docker Desktop u OrbStack");
}

if (dockerOk) {
  try {
    const estadoJson = JSON.parse(ejecutar("pnpm", ["exec", "supabase", "status", "-o", "json"]));
    const apiUrl = String(estadoJson.API_URL ?? "");
    const dbUrl = String(estadoJson.DB_URL ?? "");
    const esLocal = dbUrl.includes("127.0.0.1") || dbUrl.includes("localhost");
    registrar(esLocal ? "OK" : "FAIL", "Supabase local", `API=${apiUrl || "sin URL"}`);
  } catch {
    registrar("WARN", "Supabase local", "detenido; ejecute `pnpm db:start` (o `KIN_INCLUDE_REALTIME=1 pnpm db:start`)");
  }
}

// 3. Archivo .env (solo existencia, nunca se lee contenido)
registrar(
  existsSync(path.join(raiz, ".env")) ? "OK" : "WARN",
  "Archivo .env local",
  existsSync(path.join(raiz, ".env")) ? "presente (contenido no inspeccionado)" : "ausente (ver .env.example)",
);

// 4. Activos públicos críticos
for (const relativo of [
  "public/robots.txt",
  "public/.well-known/security.txt",
  "public/favicon.ico",
  "public/manifest.webmanifest",
  "public/icons/icono-maestro.svg",
  "DESIGN.md",
  "THIRD_PARTY_NOTICES.md",
]) {
  registrar(existsSync(path.join(raiz, relativo)) ? "OK" : "FAIL", `Activo ${relativo}`);
}

// 5. Paridad de skills espejo (.claude/skills -> .agents/skills)
const rutaSkillsClaude = path.join(raiz, ".claude", "skills");
if (existsSync(rutaSkillsClaude)) {
  const esEnlace = lstatSync(rutaSkillsClaude).isSymbolicLink();
  registrar("OK", "Skills del proyecto", esEnlace ? ".claude/skills enlazado" : "directorio presente");
} else {
  registrar("WARN", "Skills del proyecto", "falta .claude/skills");
}

// 6. Herramientas locales de auditoría (opcionales pero recomendadas)
for (const bin of ["shellcheck", "actionlint", "gitleaks"]) {
  try {
    ejecutar("which", [bin]);
    registrar("OK", `Herramienta ${bin}`, "disponible");
  } catch {
    registrar("WARN", `Herramienta ${bin}`, "no instalada (se omitirá o marcará en modo estricto)");
  }
}

if (fallos > 0) {
  console.error(`\nDoctor finalizó con ${fallos} fallo(s).`);
  process.exit(1);
}
console.log("\nDoctor completado sin fallos críticos.");
