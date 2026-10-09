import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import astro from "eslint-plugin-astro";
import globals from "globals";

// La regla cubre módulos de dominio directos y anidados sin enumerarlos.
// Supabase, auth.ts y los tests son las únicas excepciones explícitas.
const DOMAIN_FILES = ["src/lib/**/*.ts"];
const DOMAIN_EXEMPT = [
  "src/lib/auth.ts",
  "src/lib/**/*.test.ts",
  "src/lib/supabase/**",
];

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
