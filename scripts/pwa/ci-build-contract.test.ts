import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
const buildJob = workflow.match(/\n  build:\n([\s\S]*?)(?=\n  [a-z][\w-]*:|$)/)?.[1] ?? "";

describe("contrato de Service Worker en CI", () => {
  it("verifica el artefacto de Vercel después de producirlo", () => {
    expect(buildJob).toContain("- run: pnpm build");
    expect(buildJob).toContain("- run: pnpm test:sw-build");
  });
});
