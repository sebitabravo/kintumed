import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
