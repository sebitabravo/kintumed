import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const REGLA = "no-restricted-imports";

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
    return resultado.messages.filter((m) => m.ruleId === REGLA);
  };

  beforeAll(() => {
    eslint = new ESLint({ cwd: process.cwd() });
  });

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
});
