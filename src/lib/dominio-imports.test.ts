import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const REGLA = "no-restricted-imports";

const IMPORTS_PROHIBIDOS = [
  'import { defineConfig } from "astro/config";',
  'import { getCollection } from "astro:content";',
  'import { createServerClient } from "@supabase/ssr";',
  'import vercel from "@astrojs/vercel";',
].join("\n");

describe("regla de imports del dominio (eslint.config.js)", () => {
  let eslint: ESLint;

  const reglasDe = async (code: string, filePath: string) => {
    const [resultado] = await eslint.lintText(code, { filePath });
    return resultado.messages.filter((m) => m.ruleId === REGLA);
  };

  beforeAll(() => {
    eslint = new ESLint({ cwd: process.cwd() });
  });

  it("rejects framework and infrastructure imports in a domain file", async () => {
    const errores = await reglasDe(IMPORTS_PROHIBIDOS, "src/lib/estados.ts");
    expect(errores).toHaveLength(4);
    expect(errores.every((e) => e.severity === 2)).toBe(true);
  });

  it.each(["src/lib/supabase/client.ts", "src/lib/auth.ts"])(
    "allows the same imports in the adapter %s",
    async (ruta) => {
      expect(await reglasDe(IMPORTS_PROHIBIDOS, ruta)).toEqual([]);
    },
  );

  it("accepts a domain file without framework imports", async () => {
    const limpio = "export const SUMA = (a: number, b: number): number => a + b;\n";
    expect(await reglasDe(limpio, "src/lib/estados.ts")).toEqual([]);
  });
});
