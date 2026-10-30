import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
const buildJob = workflow.match(/\n {2}build:\n([\s\S]*?)(?=\n {2}[a-z][\w-]*:|$)/)?.[1] ?? "";

describe("contrato de Service Worker en CI", () => {
  it("verifica el artefacto de Vercel en un único paso que también construye", () => {
    expect(buildJob).toContain("- run: pnpm test:sw-build");
    expect(buildJob).not.toContain("- run: pnpm build");
  });
});
