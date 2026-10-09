import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

// El guard revisa force-add de `datos-reales/` y planillas (ES3, AGENTS.md).
const PLANILLA = /\.(xlsx|xlsm|xls|ods)$/i;
const rutasProhibidas = (versionados: string[]) =>
  versionados.filter((ruta) =>
    ruta.replaceAll("\\", "/").split("/").includes("datos-reales") || PLANILLA.test(ruta),
  );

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
