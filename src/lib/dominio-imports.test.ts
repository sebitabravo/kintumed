import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const REGLA = "no-restricted-imports";
const REGLA_ADAPTADORES = "kintumed/no-restricted-domain-adapters";

const LINEAS_PROHIBIDAS = [
  'import { defineConfig } from "astro/config";',
  'import { getCollection } from "astro:content";',
  'import { createServerClient } from "@supabase/ssr";',
  'import vercel from "@astrojs/vercel";',
];
const IMPORTS_PROHIBIDOS = LINEAS_PROHIBIDAS.join("\n");

describe("regla de imports del dominio (eslint.config.js)", () => {
  let eslint: ESLint;

  const reglasDe = async (code: string, filePath: string) => {
    const [resultado] = await eslint.lintText(code, { filePath });
    return resultado.messages.filter(
      (m) => m.ruleId === REGLA || m.ruleId === REGLA_ADAPTADORES,
    );
  };

  const reglasDeAdaptadores = async (code: string, filePath: string) => {
    return (await reglasDe(code, filePath)).filter(
      (m) => m.ruleId === REGLA_ADAPTADORES,
    );
  };

  // El primer lintText carga configuración y parsers (arranque en frío de ESLint, TODO ítem 10). Se paga aquí,
  // con su propio límite, y no dentro de la primera prueba, que tiene 5 s.
  beforeAll(async () => {
    eslint = new ESLint({ cwd: process.cwd() });
    await eslint.lintText("", { filePath: "src/lib/estados.ts" });
  }, 60_000);

  it.each([
    "src/lib/estados.ts",
    "src/lib/modulo-nuevo.ts",
    "src/lib/dominio/estados.ts",
  ])(
    "rejects framework and infrastructure imports in the domain file %s",
    async (ruta) => {
      const errores = await reglasDe(IMPORTS_PROHIBIDOS, ruta);
      expect(errores).toHaveLength(LINEAS_PROHIBIDAS.length);
      expect(errores.every((e) => e.severity === 2)).toBe(true);
    },
  );

  it.each([
    ["src/lib/supabase/client.ts", "import { auth } from '../auth';"],
    ["src/lib/supabase/anidado/client.ts", "import { auth } from '../../auth';"],
    ["src/lib/auth.ts", "import { client } from './supabase/client';"],
    ["src/lib/estados.test.ts", "import { client } from './supabase/client';"],
    ["src/lib/dominio/estados.test.ts", "import { client } from '../supabase/client';"],
  ])("preserves local adapter imports for exempt file %s", async (ruta, codigo) => {
    expect(await reglasDeAdaptadores(codigo, ruta)).toEqual([]);
  });

  it.each([
    "src/lib/supabase/client.ts",
    "src/lib/supabase/anidado/client.ts",
    "src/lib/auth.ts",
    "src/lib/estados.test.ts",
    "src/lib/dominio/estados.test.ts",
  ])(
    "allows the same imports in the exempt file %s",
    async (ruta) => {
      expect(await reglasDe(IMPORTS_PROHIBIDOS, ruta)).toEqual([]);
    },
  );

  it("accepts a domain file without framework imports", async () => {
    const limpio = "export const SUMA = (a: number, b: number): number => a + b;\n";
    expect(await reglasDe(limpio, "src/lib/estados.ts")).toEqual([]);
    expect(await reglasDe(limpio, "src/lib/dominio/estados.ts")).toEqual([]);
  });

  it.each([
    ["import { cliente } from '../supabase/client';", "src/lib/dominio/estados.ts"],
    ["export { cliente } from '../supabase/../supabase/client.ts';", "src/lib/dominio/estados.ts"],
    ["export * from '../supabase/client.js';", "src/lib/dominio/estados.ts"],
    ["import { cliente } from '@/lib/supabase/client';", "src/lib/dominio/estados.ts"],
    ["export type { Cliente } from '@/lib/supabase/client.js';", "src/lib/dominio/estados.ts"],
    ["export { auth } from '../auth';", "src/lib/dominio/estados.ts"],
    ["import { auth } from '@/lib/auth.js';", "src/lib/dominio/estados.ts"],
    ["type Sesion = import('../auth.js').Sesion;", "src/lib/dominio/estados.ts"],
    ["const cliente = import('@/lib/supabase/client.ts');", "src/lib/dominio/estados.ts"],
    ["const cliente = require('../supabase/client');", "src/lib/dominio/estados.ts"],
  ])("rejects adapter imports and reexports %s", async (code, ruta) => {
    expect(await reglasDeAdaptadores(code, ruta)).toHaveLength(1);
  });

  it("allows nested domain auth modules", async () => {
    expect(
      await reglasDeAdaptadores(
        "import { validar } from './auth.js';",
        "src/lib/dominio/estados.ts",
      ),
    ).toEqual([]);
    expect(
      await reglasDeAdaptadores(
        "import { validar } from './dominio/auth.js';",
        "src/lib/estados.ts",
      ),
    ).toEqual([]);
  });

  // Lanza un proceso Node que arranca ESLint en frío: su costo no cabe en el límite de 5 s por defecto.
  it("anchors the rule to the config when ESLint runs from another cwd", () => {
    const repoRoot = process.cwd();
    const isolatedCwd = mkdtempSync(path.join(os.tmpdir(), "kintumed-eslint-cwd-"));
    const script = `
      const path = require("node:path");
      const { createRequire } = require("node:module");
      const repoRoot = ${JSON.stringify(repoRoot)};
      const requireRepo = createRequire(path.join(repoRoot, "package.json"));
      const { ESLint } = requireRepo("eslint");
      (async () => {
        const eslint = new ESLint({
          cwd: repoRoot,
          overrideConfigFile: path.join(repoRoot, "eslint.config.js"),
        });
        const [result] = await eslint.lintText(
          "import { cliente } from '../supabase/client';",
          { filePath: path.join(repoRoot, "src/lib/dominio/estados.ts") },
        );
        console.log(JSON.stringify(result.messages.map(({ ruleId, severity }) => ({ ruleId, severity }))));
      })().catch((error) => { console.error(error); process.exitCode = 1; });
    `;

    try {
      const output = execFileSync(process.execPath, ["-e", script], {
        cwd: isolatedCwd,
        encoding: "utf8",
      });
      const messages = JSON.parse(output.trim());
      expect(messages).toContainEqual({ ruleId: REGLA_ADAPTADORES, severity: 2 });
    } finally {
      rmSync(isolatedCwd, { recursive: true, force: true });
    }
  }, 30_000);
});
