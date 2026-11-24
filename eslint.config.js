import path from "node:path";
import { fileURLToPath } from "node:url";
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
const REPO_ROOT = fileURLToPath(new URL(".", import.meta.url));
const LIB_ROOT = path.join(REPO_ROOT, "src", "lib");
const SUPABASE_ROOT = path.join(LIB_ROOT, "supabase");
const AUTH_MODULE = path.join(LIB_ROOT, "auth");

const domainAdapterImportsRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Prohíbe imports locales directos del dominio a adaptadores conocidos.",
    },
    messages: {
      restricted:
        "El dominio no importa directamente adaptadores locales de infraestructura.",
    },
  },
  create(context) {
    const filename = path.resolve(context.filename ?? context.getFilename());
    const relativeFilename = path.relative(LIB_ROOT, filename);
    const inLib =
      relativeFilename !== "" &&
      relativeFilename !== ".." &&
      !relativeFilename.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativeFilename);
    const isTest = relativeFilename.endsWith(".test.ts");
    const isAdapter =
      relativeFilename === "supabase" ||
      relativeFilename.startsWith(`supabase${path.sep}`) ||
      filename === `${AUTH_MODULE}.ts`;

    if (!inLib || isTest || isAdapter) {
      return {};
    }

    const pointsToAdapter = (specifier) => {
      if (typeof specifier !== "string") {
        return false;
      }

      let target;
      if (specifier.startsWith("@/")) {
        target = path.resolve(REPO_ROOT, "src", specifier.slice(2));
      } else if (specifier.startsWith(".")) {
        target = path.resolve(path.dirname(filename), specifier);
      } else {
        return false;
      }

      const supabaseRelative = path.relative(SUPABASE_ROOT, target);
      const pointsToSupabase =
        supabaseRelative === "" ||
        (supabaseRelative !== ".." &&
          !supabaseRelative.startsWith(`..${path.sep}`) &&
          !path.isAbsolute(supabaseRelative));
      const authStem = target.replace(/\.(?:ts|js)$/i, "");

      return pointsToSupabase || authStem === AUTH_MODULE;
    };

    const check = (node, specifier) => {
      if (pointsToAdapter(specifier)) {
        context.report({ node, messageId: "restricted" });
      }
    };

    const checkSource = (node) => check(node, node.source?.value);

    return {
      ImportDeclaration: checkSource,
      ExportNamedDeclaration: checkSource,
      ExportAllDeclaration: checkSource,
      ImportExpression(node) {
        check(node, node.source?.value);
      },
      TSImportType(node) {
        check(node, node.source.value);
      },
      CallExpression(node) {
        if (node.callee.type === "Identifier" && node.callee.name === "require") {
          check(node, node.arguments[0]?.value);
        }
      },
    };
  },
};

export default defineConfig(
  {
    ignores: [
      "dist/",
      ".astro/",
      ".vercel/",
      "node_modules/",
      "drizzle/",
      "coverage/",
      "test-results/",
      "playwright-report/",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ["scripts/k6/**/*.js"],
    languageOptions: { globals: { __ENV: "readonly" } },
  },
  {
    files: DOMAIN_FILES,
    ignores: DOMAIN_EXEMPT,
    plugins: {
      kintumed: { rules: { "no-restricted-domain-adapters": domainAdapterImportsRule } },
    },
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
      "kintumed/no-restricted-domain-adapters": "error",
    },
  },
);
