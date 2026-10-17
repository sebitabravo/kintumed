import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const CLI = fileURLToPath(new URL("./cli.ts", import.meta.url));

describe("CLI de la semilla", () => {
  it("carga el generador y se detiene en la guarda local antes de conectar", () => {
    const result = spawnSync(process.execPath, [CLI], {
      cwd: REPO,
      encoding: "utf8",
      env: { DATABASE_URL: "", PATH: "" },
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "No se pudo aplicar la semilla: Docker no está disponible. Inicia Docker u OrbStack antes de cargar la semilla.",
    );
    expect(result.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
    expect(result.stdout).toBe("");
  });
});
