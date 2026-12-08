import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// El guard revisa force-add de `datos-reales/` y planillas (ES3, AGENTS.md).
const PLANILLA = /\.(xlsx|xlsm|xls|ods)$/i;
const rutasProhibidas = (versionados: string[]) =>
  versionados.filter((ruta) =>
    ruta.replaceAll("\\", "/").split("/").includes("datos-reales") || PLANILLA.test(ruta),
  );

describe("pruebas sin contraseñas literales", () => {
  it("usa marcadores en lugar de contraseñas de ejemplo en todas las pruebas de src", () => {
    const raizSrc = fileURLToPath(new URL(".", import.meta.url));
    const literales = ["password123", "secret-password", "wrong-password"];
    // Este archivo describe los literales, así que queda fuera del barrido.
    const pruebas = readdirSync(raizSrc, { recursive: true, encoding: "utf8" }).filter(
      (ruta) => ruta.endsWith(".test.ts") && !ruta.endsWith("repo-guardas.test.ts"),
    );

    for (const ruta of pruebas) {
      const texto = readFileSync(path.join(raizSrc, ruta), "utf8");
      for (const literal of literales) {
        expect(texto.includes(literal), `${ruta} contiene ${literal}`).toBe(false);
      }
    }
  });
});

describe("guardas del repositorio contra datos reales", () => {
  it("no tiene rutas reservadas ni planillas versionadas", () => {
    const versionados = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
      .split("\0")
      .filter(Boolean);

    expect(rutasProhibidas(versionados)).toEqual([]);
  });

  it("detects forced files in datos-reales and retains the spreadsheet ban", () => {
    const repo = mkdtempSync(path.join(os.tmpdir(), "kintumed-repo-guard-"));
    const archivosProhibidos = [
      "datos-reales/nota-sintetica.txt",
      "nested/datos-reales/fixture.json",
      "nested/planillas/formulario.xlsx",
      "nested/planillas/formulario.xlsm",
      "nested/planillas/formulario.xls",
      "nested/planillas/formulario.ods",
      "nested/planillas/formulario-mayusculas.XLSX",
    ];

    try {
      execFileSync("git", ["init", "--quiet"], { cwd: repo });
      writeFileSync(
        path.join(repo, ".gitignore"),
        readFileSync(new URL("../.gitignore", import.meta.url), "utf8"),
      );
      writeFileSync(path.join(repo, "sintetico.csv"), "codigo\nPAC-0001\n");
      mkdirSync(path.join(repo, "not-datos-reales"), { recursive: true });
      writeFileSync(path.join(repo, "not-datos-reales", "fixture.txt"), "synthetic only\n");
      mkdirSync(path.dirname(path.join(repo, archivosProhibidos[0])), { recursive: true });
      mkdirSync(path.dirname(path.join(repo, archivosProhibidos[1])), { recursive: true });
      mkdirSync(path.join(repo, "nested", "planillas"), { recursive: true });
      for (const archivo of archivosProhibidos) {
        writeFileSync(path.join(repo, archivo), "synthetic only\n");
      }

      const carpetasIgnoradas = execFileSync(
        "git",
        [
          "check-ignore",
          "--",
          "datos-reales/nota-sintetica.txt",
          "nested/datos-reales/fixture.json",
        ],
        { cwd: repo, encoding: "utf8" },
      )
        .trim()
        .split("\n");
      expect(carpetasIgnoradas).toEqual([
        "datos-reales/nota-sintetica.txt",
        "nested/datos-reales/fixture.json",
      ]);

      execFileSync(
        "git",
        ["add", "--", ".gitignore", "sintetico.csv", "not-datos-reales/fixture.txt"],
        { cwd: repo },
      );
      execFileSync("git", ["add", "-f", "--", ...archivosProhibidos], { cwd: repo });
      const versionados = execFileSync("git", ["ls-files", "-z"], {
        cwd: repo,
        encoding: "utf8",
      })
        .split("\0")
        .filter(Boolean);

      expect(versionados).toContain("sintetico.csv");
      expect(versionados).toContain("not-datos-reales/fixture.txt");
      expect(rutasProhibidas(versionados).sort()).toEqual(archivosProhibidos.sort());
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});

// D-16: texto canónico de https://www.apache.org/licenses/LICENSE-2.0.txt
const SHA256_APACHE_2_0 = "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30";
const leerRaiz = (archivo: string) => readFileSync(new URL(`../${archivo}`, import.meta.url), "utf8");

describe("licencia del repositorio (D-16)", () => {
  it("conserva el texto canónico de Apache-2.0 y su identificador SPDX en package.json", () => {
    // Un checkout con core.autocrlf=true cambia los saltos de línea, no el texto de la licencia.
    const licencia = leerRaiz("LICENSE").replaceAll("\r\n", "\n");

    expect(createHash("sha256").update(licencia).digest("hex")).toBe(SHA256_APACHE_2_0);
    expect(JSON.parse(leerRaiz("package.json")).license).toBe("Apache-2.0");
  });

  it("conserva en NOTICE la autoría (aviso retirado con D-26)", () => {
    const aviso = leerRaiz("NOTICE");

    expect(aviso).toContain("Sebastián Bravo");
    expect(aviso).toContain("Luis Huiriqueo");
    expect(aviso).not.toContain("Prototipo académico");
  });
});

describe("guardas contra deriva de build, BD, CI y documentación", () => {
  it("no expone archivos de prueba como rutas SSR activas en src/pages/", () => {
    const raizPages = fileURLToPath(new URL("./pages", import.meta.url));
    const rutasFiltradas = readdirSync(raizPages, { recursive: true, encoding: "utf8" })
      .map((ruta) => ruta.replaceAll("\\", "/"))
      .filter((ruta) => /\.test\.[cm]?[jt]sx?$/u.test(ruta))
      .filter((ruta) => {
        const segmentos = ruta.split("/");
        return !segmentos.some((segmento) => segmento.startsWith("_"));
      });

    expect(rutasFiltradas).toEqual([]);
  });

  it("mantiene paridad 1:1 entre las tablas de src/db/schema.ts y scripts/db/verify-restore.sh", () => {
    const schema = leerRaiz("src/db/schema.ts");
    const tablasSchema = [...schema.matchAll(/pgTable\(\s*"([a-z_]+)"/gu)].map((m) => m[1]).sort();

    const restore = leerRaiz("scripts/db/verify-restore.sh");
    const tablasRestore = [...restore.matchAll(/SELECT '([a-z_]+)'/gu)].map((m) => m[1]).sort();

    expect(tablasSchema.length).toBeGreaterThanOrEqual(30);
    expect(tablasRestore).toEqual(tablasSchema);
  });

  it("fija por SHA de 40 caracteres todas las acciones externas de GitHub Actions", () => {
    const raizGithub = fileURLToPath(new URL("../.github", import.meta.url));
    const archivosYaml = readdirSync(raizGithub, { recursive: true, encoding: "utf8" })
      .map((ruta) => ruta.replaceAll("\\", "/"))
      .filter((ruta) => /^(workflows|actions)\/.*\.ya?ml$/u.test(ruta));

    const sinPin: string[] = [];
    for (const archivo of archivosYaml) {
      const texto = readFileSync(path.join(raizGithub, archivo), "utf8");
      for (const linea of texto.split(/\r?\n/u)) {
        const match = /^\s*-?\s*uses:\s*([^\s#]+)/u.exec(linea);
        if (!match) continue;
        const ref = match[1];
        if (ref.startsWith("./")) continue;
        if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_./-]+)?@[0-9a-f]{40}$/u.test(ref)) {
          sinPin.push(`${archivo}: ${ref}`);
        }
      }
    }

    expect(sinPin).toEqual([]);
  });

  it("alinea la versión de astro en pnpm-workspace.yaml y bloquea subdependencias exóticas", () => {
    const pkg = JSON.parse(leerRaiz("package.json")) as { dependencies: Record<string, string> };
    const workspace = leerRaiz("pnpm-workspace.yaml");

    expect(workspace).toContain(`"@vite-pwa/astro>astro": "${pkg.dependencies.astro}"`);
    expect(workspace).toMatch(/^blockExoticSubdeps:\s*true$/mu);
  });

  it("no menciona repositorios personales ajenos al proyecto en docs/", () => {
    const raizDocs = fileURLToPath(new URL("../docs", import.meta.url));
    const archivos = readdirSync(raizDocs, { recursive: true, encoding: "utf8" })
      .map((ruta) => ruta.replaceAll("\\", "/"))
      .filter((ruta) => /\.(md|html|svg)$/u.test(ruta));

    const menciones: string[] = [];
    for (const archivo of archivos) {
      const texto = readFileSync(path.join(raizDocs, archivo), "utf8");
      if (/\bshorts-studio\b/iu.test(texto)) menciones.push(archivo);
    }

    expect(menciones).toEqual([]);
  });

  it("exige persist-credentials: false en todos los actions/checkout de GitHub Actions", () => {
    const raizWorkflows = fileURLToPath(new URL("../.github/workflows", import.meta.url));
    const archivos = readdirSync(raizWorkflows, { encoding: "utf8" }).filter((f) => /\.ya?ml$/u.test(f));
    const faltantes: string[] = [];

    for (const archivo of archivos) {
      const lineas = readFileSync(path.join(raizWorkflows, archivo), "utf8").split(/\r?\n/u);
      for (let i = 0; i < lineas.length; i += 1) {
        if (!/uses:\s*actions\/checkout@/u.test(lineas[i] ?? "")) continue;
        const bloque = lineas.slice(i, i + 6).join("\n");
        if (!/persist-credentials:\s*false/u.test(bloque)) {
          faltantes.push(`${archivo}:${i + 1}`);
        }
      }
    }

    expect(faltantes).toEqual([]);
  });

  it("no deja llamadas de depuración (console.log, console.debug o debugger) en código fuente de src/", () => {
    const raizSrc = fileURLToPath(new URL(".", import.meta.url));
    const archivos = readdirSync(raizSrc, { recursive: true, encoding: "utf8" })
      .map((ruta) => ruta.replaceAll("\\", "/"))
      .filter((ruta) => /\.(ts|tsx|js|mjs|astro)$/u.test(ruta) && !/\.test\.[cm]?[jt]sx?$/u.test(ruta));

    const hallazgos: string[] = [];
    for (const archivo of archivos) {
      const texto = readFileSync(path.join(raizSrc, archivo), "utf8");
      if (/\bconsole\.(?:log|debug)\s*\(/u.test(texto) || /^\s*debugger\s*;?\s*$/mu.test(texto)) {
        hallazgos.push(archivo);
      }
    }

    expect(hallazgos).toEqual([]);
  });

  it("mantiene higiene de cadena de suministro en package.json, pnpm-lock.yaml, .nvmrc y Dependabot", () => {
    const pkg = JSON.parse(leerRaiz("package.json")) as {
      engines?: { node?: string };
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const todasDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    const exoticas = Object.entries(todasDeps).filter(([, spec]) =>
      /^(?:git\+|github:|https?:|file:|link:)/iu.test(spec),
    );
    expect(exoticas).toEqual([]);

    const nvmrc = leerRaiz(".nvmrc").trim();
    expect(nvmrc).toMatch(/^22\.\d+\.\d+$/u);
    expect(pkg.engines?.node).toContain(`>=${nvmrc}`);
    expect(leerRaiz(".github/actions/setup/action.yml")).toContain("node-version-file: .nvmrc");

    const workspace = leerRaiz("pnpm-workspace.yaml");
    const minAgeMatch = workspace.match(/^minimumReleaseAge:\s*(\d+)/mu);
    const dependabot = leerRaiz(".github/dependabot.yml");
    const diasDependabot = [...dependabot.matchAll(/default-days:\s*(\d+)/gu)].map((m) => Number(m[1]));
    expect(minAgeMatch?.[1]).toBeTruthy();
    const diasWorkspace = Number(minAgeMatch![1]) / (60 * 24);
    expect(diasDependabot.length).toBeGreaterThan(0);
    for (const dias of diasDependabot) expect(dias).toBe(diasWorkspace);

    const lockfile = leerRaiz("pnpm-lock.yaml");
    const integridades = [...lockfile.matchAll(/integrity:\s*(\S+)/gu)].map((m) => m[1]!);
    expect(integridades.length).toBeGreaterThan(50);
    const sinSha512 = integridades.filter((hash) => !hash.startsWith("sha512-"));
    expect(sinSha512).toEqual([]);
  });

  it("verifica frontmatter de skills, espejo .claude/skills, .gitignore de .env y cero rutas locales en docs", () => {
    const raizRepo = fileURLToPath(new URL("..", import.meta.url));
    const raizSkills = path.join(raizRepo, ".agents", "skills");
    const carpetasSkills = readdirSync(raizSkills, { withFileTypes: true }).filter((d) => d.isDirectory());
    expect(carpetasSkills.length).toBeGreaterThanOrEqual(10);

    for (const carpeta of carpetasSkills) {
      const rutaSkill = path.join(raizSkills, carpeta.name, "SKILL.md");
      expect(existsSync(rutaSkill), `falta SKILL.md en ${carpeta.name}`).toBe(true);
      const contenido = readFileSync(rutaSkill, "utf8");
      expect(contenido.startsWith("---\n"), `${carpeta.name}/SKILL.md sin frontmatter YAML`).toBe(true);
      expect(contenido, `${carpeta.name}/SKILL.md sin campo name`).toMatch(/^name:\s*\S+/mu);
      expect(contenido, `${carpeta.name}/SKILL.md sin campo description`).toMatch(/^description:\s*\S+/mu);
    }

    const espejoClaude = path.join(raizRepo, ".claude", "skills");
    expect(existsSync(espejoClaude)).toBe(true);
    expect(lstatSync(espejoClaude).isSymbolicLink() || lstatSync(espejoClaude).isDirectory()).toBe(true);

    const gitignore = leerRaiz(".gitignore");
    expect(gitignore).toMatch(/^\.env$/mu);
    expect(gitignore).toMatch(/^\.env\.\*$/mu);

    const archivosDoc = [
      "README.md",
      "AGENTS.md",
      "SECURITY.md",
      "REVIEW.md",
      ...readdirSync(path.join(raizRepo, "docs"), { recursive: true, encoding: "utf8" })
        .map((r) => `docs/${r.replaceAll("\\", "/")}`)
        .filter((r) => /\.(md|html)$/u.test(r)),
    ];
    const rutasLocales: string[] = [];
    for (const archivo of archivosDoc) {
      const texto = readFileSync(path.join(raizRepo, archivo), "utf8");
      if (/\/Users\/[a-zA-Z0-9._-]+\/|C:\\Users\\/u.test(texto)) rutasLocales.push(archivo);
    }
    expect(rutasLocales).toEqual([]);
  });
});
