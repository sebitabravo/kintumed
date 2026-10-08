import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import astro from "eslint-plugin-astro";
import globals from "globals";

// Todo archivo directo de src/lib es dominio sin que haya que listarlo: un módulo nuevo queda cubierto solo.
// src/lib/supabase/** queda fuera por no ser recursivo; auth.ts es adaptador (decisión del usuario) y los tests
// pueden importar lo que necesiten.
const DOMAIN_FILES = ["src/lib/*.ts"];
const DOMAIN_EXEMPT = ["src/lib/auth.ts", "src/lib/*.test.ts"];

export default defineConfig(
  { ignores: ["dist/", ".astro/", ".vercel/", "node_modules/", "drizzle/", "coverage/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: DOMAIN_FILES,
    ignores: DOMAIN_EXEMPT,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["astro", "astro:*", "@astrojs/*", "@supabase/*"],
              message: "El dominio de src/lib no importa framework ni infraestructura.",
            },
          ],
        },
      ],
    },
  },
);
