import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  scripts: Record<string, string>;
};
const vitestConfig = readFileSync(new URL("../vitest.config.ts", import.meta.url), "utf8");
const integrationProjectPattern = new RegExp(
  [
    String.raw`name:\s*["']integration["']`,
    String.raw`[\s\S]*?include:\s*\[\s*["']tests\/\*\*\/\*\.test\.ts["']\s*\]`,
    String.raw`[\s\S]*?fileParallelism:\s*false`,
  ].join(""),
);

describe("Vitest suite boundaries", () => {
  it("runs only unit tests by default and keeps database tests explicit", () => {
    expect(packageJson.scripts.test).toBe("vitest run --project unit");
    expect(packageJson.scripts["test:integration"]).toBe("vitest run --project integration");
    expect(vitestConfig).toMatch(
      /name:\s*["']unit["'][\s\S]*?include:\s*\[\s*["']src\/\*\*\/\*\.test\.ts["']\s*,\s*["']scripts\/\*\*\/\*\.test\.ts["']\s*\]/,
    );
    expect(vitestConfig).toMatch(integrationProjectPattern);
    expect(vitestConfig).not.toMatch(/^[ \t]{4}fileParallelism:\s*false/m);
    expect(existsSync(new URL("./db/esquema.test.ts", import.meta.url))).toBe(false);
    expect(existsSync(new URL("../tests/integration/esquema.test.ts", import.meta.url))).toBe(true);
  });
});
