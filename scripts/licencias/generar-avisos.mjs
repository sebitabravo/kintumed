import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pkg = JSON.parse(readFileSync(path.join(raiz, "package.json"), "utf8"));
const deps = Object.entries(pkg.dependencies ?? {}).sort(([a], [b]) => a.localeCompare(b));

const filas = deps.map(([nombre, versionDeclarada]) => {
  const rutaPkg = path.join(raiz, "node_modules", nombre, "package.json");
  const meta = JSON.parse(readFileSync(rutaPkg, "utf8"));
  const licencia = typeof meta.license === "string"
    ? meta.license
    : (meta.license?.type ?? "Consultar paquete");
  const autor = typeof meta.author === "string"
    ? meta.author
    : (meta.author?.name ?? meta.homepage ?? "Mantenedores del paquete");
  const limpioAutor = String(autor).replace(/\|/g, "\\|");
  return `| \`${nombre}\` | \`${meta.version ?? versionDeclarada}\` | ${licencia} | ${limpioAutor} |`;
});

const contenido = [
  "# Avisos de licencias de terceros — Kintumed",
  "",
  "Kintumed se distribuye bajo la licencia **Apache-2.0** (ver `LICENSE` y `NOTICE`).",
  "Esta tabla inventaría todas las dependencias directas de ejecución declaradas en `package.json`",
  "para revisión técnica, legal y de TI hospitalaria (gate G0).",
  "",
  "| Paquete | Versión | Licencia | Autor / Origen |",
  "| --- | --- | --- | --- |",
  ...filas,
  "",
  "## Tipografía embebida",
  "",
  "- **Source Sans 3 Variable** (`@fontsource-variable/source-sans-3`): distribuida bajo",
  "  **SIL Open Font License 1.1** (Google Inc. / Adobe). El texto completo de la licencia",
  "  se reproduce en `DESIGN.md` (sección *Atribución*).",
  "",
  "## Regeneración",
  "",
  "```bash",
  "pnpm licencias:generar",
  "```",
  "",
].join("\n");

writeFileSync(path.join(raiz, "THIRD_PARTY_NOTICES.md"), contenido, "utf8");
console.log(`THIRD_PARTY_NOTICES.md actualizado (${deps.length} dependencias de ejecución).`);
