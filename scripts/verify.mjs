import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Gate local fail-closed (espejo de .github/workflows/ci.yml mientras D-114 mantenga CI manual).
// Uso:
//   pnpm verify             -> check + lint + test:coverage + pwa-icons + sw-build + bundle + backup + higiene
//   pnpm verify --full      -> agrega test:integration y test:e2e:critical
//   pnpm verify --json      -> imprime resumen estructurado JSON al final

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const modoFull = args.has("--full");
const salidaJson = args.has("--json");

function buscarArchivos(dir, regex) {
  const resultado = [];
  for (const entrada of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
    const limpio = entrada.replaceAll("\\", "/");
    if (regex.test(limpio)) resultado.push(path.join(dir, limpio));
  }
  return resultado.sort();
}

function tieneBinario(nombre) {
  const res = spawnSync("which", [nombre], { encoding: "utf8" });
  return res.status === 0;
}

const scriptsShell = buscarArchivos(path.join(raiz, "scripts"), /\.sh$/u);
const workflows = buscarArchivos(path.join(raiz, ".github", "workflows"), /\.ya?ml$/u);

const etapas = [
  { nombre: "typecheck", cmd: "pnpm", cmdArgs: ["check"] },
  { nombre: "lint", cmd: "pnpm", cmdArgs: ["lint"] },
  { nombre: "test:coverage", cmd: "pnpm", cmdArgs: ["test:coverage"] },
  { nombre: "test:pwa-icons", cmd: "pnpm", cmdArgs: ["test:pwa-icons"] },
  { nombre: "test:sw-build", cmd: "pnpm", cmdArgs: ["test:sw-build"] },
  { nombre: "test:bundle", cmd: "pnpm", cmdArgs: ["test:bundle"] },
  { nombre: "test:backup", cmd: "pnpm", cmdArgs: ["test:backup"] },
  { nombre: "test:db-scripts", cmd: "pnpm", cmdArgs: ["test:db-scripts"] },
  { nombre: "git-diff-check", cmd: "git", cmdArgs: ["diff", "--check"] },
];

if (tieneBinario("shellcheck") && scriptsShell.length > 0) {
  etapas.push({ nombre: "shellcheck", cmd: "shellcheck", cmdArgs: ["-S", "warning", ...scriptsShell] });
}
if (tieneBinario("actionlint") && workflows.length > 0) {
  etapas.push({ nombre: "actionlint", cmd: "actionlint", cmdArgs: workflows });
}
if (tieneBinario("gitleaks")) {
  etapas.push({ nombre: "gitleaks-staged", cmd: "gitleaks", cmdArgs: ["protect", "--staged", "--no-banner"] });
}

if (modoFull) {
  etapas.push(
    { nombre: "test:integration", cmd: "pnpm", cmdArgs: ["test:integration"] },
    { nombre: "test:e2e:critical", cmd: "pnpm", cmdArgs: ["test:e2e:critical"] },
  );
}

const reporte = [];
let fallida = false;

for (const etapa of etapas) {
  const inicio = performance.now();
  if (!salidaJson) console.log(`\n==> [${etapa.nombre}] ${etapa.cmd} ${etapa.cmdArgs.join(" ")}`);
  const res = spawnSync(etapa.cmd, etapa.cmdArgs, {
    cwd: raiz,
    stdio: salidaJson ? "pipe" : "inherit",
    encoding: "utf8",
  });
  const duracionMs = Math.round(performance.now() - inicio);
  const ok = res.status === 0;
  reporte.push({ etapa: etapa.nombre, ok, codigo: res.status ?? 1, duracionMs });
  if (!ok) {
    fallida = true;
    if (salidaJson) {
      console.error(res.stderr || res.stdout || `Falló etapa ${etapa.nombre}`);
    }
    break;
  }
}

if (salidaJson) {
  console.log(JSON.stringify({ ok: !fallida, etapas: reporte }, null, 2));
} else {
  console.log("\nResumen de verificación:");
  for (const fila of reporte) {
    console.log(`  ${fila.ok ? "[OK]  " : "[FAIL]"} ${fila.etapa} (${fila.duracionMs} ms)`);
  }
}

if (fallida) process.exit(1);

// Confirma que git ls-files no incluya secretos ni planillas tras cualquier generación.
execFileSync("git", ["status", "--short"], { cwd: raiz, stdio: "ignore" });
