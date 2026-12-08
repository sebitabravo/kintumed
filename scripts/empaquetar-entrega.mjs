import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Empaqueta el código fuente versionado en un ZIP limpio para entrega académica.
// Excluye secretos, planillas reales, datos-reales/ y enlaces simbólicos peligrosos.

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const destino = path.resolve(raiz, process.argv[2] || "tmp/kintumed-entrega.zip");
const BLOQUEADO = /(^|\/)(\.env(\..+)?|datos-reales\/|test-results\/|playwright-report\/)|\.(xlsx|xlsm|xls|ods)$/iu;

const versionados = execFileSync("git", ["ls-files", "-z"], { cwd: raiz, encoding: "utf8" })
  .split("\0")
  .filter(Boolean);

const incluidos = [];
for (const ruta of versionados) {
  if (BLOQUEADO.test(ruta) && !ruta.endsWith(".env.example")) continue;
  const completo = path.join(raiz, ruta);
  const stat = lstatSync(completo);
  if (stat.isSymbolicLink() || !stat.isFile()) continue;
  incluidos.push(ruta);
}

mkdirSync(path.dirname(destino), { recursive: true });
execFileSync("zip", ["-q", "-@", destino], {
  cwd: raiz,
  input: `${incluidos.join("\n")}\n`,
  encoding: "utf8",
});
console.log(`Archivo de entrega generado: ${path.relative(raiz, destino)} (${incluidos.length} archivos).`);
