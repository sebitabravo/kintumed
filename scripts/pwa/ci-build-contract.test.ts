import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
const buildJob = workflow.match(/\n {2}build:\n([\s\S]*?)(?=\n {2}[a-z][\w-]*:|$)/)?.[1] ?? "";

const packageJson = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
  scripts: Record<string, string>;
};

describe("contrato de Service Worker en CI", () => {
  it("verifica el artefacto de Vercel en un único paso que también construye", () => {
    expect(buildJob).toContain("- run: pnpm test:sw-build");
    expect(buildJob).not.toContain("- run: pnpm build");
  });

  it("construye antes de verificar el artefacto", () => {
    expect(packageJson.scripts["test:sw-build"]).toMatch(/^pnpm build && /);
  });
});
