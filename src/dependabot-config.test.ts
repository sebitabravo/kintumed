import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = resolve(import.meta.dirname, "..");
const leer = (ruta: string) => readFileSync(resolve(raiz, ruta), "utf8");

describe(".github/dependabot.yml", () => {
  const dependabot = leer(".github/dependabot.yml");

  it("cubre npm (pnpm) y GitHub Actions con actualizaciones semanales", () => {
    expect(dependabot).toMatch(/package-ecosystem: npm\b/);
    expect(dependabot).toMatch(/package-ecosystem: github-actions\b/);
    expect(dependabot.match(/interval: weekly/g)).toHaveLength(2);
  });

  it("tiene cooldown de 3 días igual a minimumReleaseAge de pnpm-workspace.yaml", () => {
    const minimos = Number(/minimumReleaseAge: (\d+)/.exec(leer("pnpm-workspace.yaml"))?.[1]);
    expect(minimos / 1440).toBe(3);
    expect(dependabot.match(/default-days: 3\b/g)).toHaveLength(2);
  });

  it("agrupa minor y patch, y limita a cinco PR abiertos por ecosistema", () => {
    expect(dependabot.match(/update-types:\n\s+- minor\n\s+- patch/g)).toHaveLength(2);
    expect(dependabot.match(/open-pull-requests-limit: 5/g)).toHaveLength(2);
  });

  it("dirige las PR al rama de integración develop", () => {
    expect(dependabot.match(/target-branch: develop/g)).toHaveLength(2);
  });
});
