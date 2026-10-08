import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Planillas con datos reales no pueden entrar al repo, ni forzando `git add -f` (ES3, AGENTS.md).
const PLANILLA = /\.(xlsx|xlsm|xls|ods)$/i;

describe("guardas del repositorio contra datos reales", () => {
  it("no tiene planillas versionadas", () => {
    const versionados = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
      .split("\0")
      .filter(Boolean);

    expect(versionados.filter((ruta) => PLANILLA.test(ruta))).toEqual([]);
  });
});
