import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import astro from "eslint-plugin-astro";
import globals from "globals";

// Archivos de dominio: no pueden depender de framework ni de infraestructura (AGENTS.md, Arquitectura).
// src/lib/supabase/** y src/lib/auth.ts son adaptadores y quedan exentos (decisión del usuario).
const DOMAIN_FILES = ["estados", "rbac", "kpi", "sync", "export", "salud", "aviso"].map(
  (name) => `src/lib/${name}.ts`,
);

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
