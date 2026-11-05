/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// getViteConfig aplica la config de Astro (alias de tsconfig, plugins .astro) para el Container API.
export default getViteConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          // `scripts/` entra porque el generador de la semilla es puro y no abre conexión.
          include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
          exclude: ["scripts/pwa/generar-iconos.test.ts"],
          environment: "node",
        },
      },
      {
        test: {
          name: "pwa-icons",
          include: ["scripts/pwa/generar-iconos.test.ts"],
          environment: "node",
        },
      },
      {
        test: {
          name: "integration",
          include: ["tests/**/*.test.ts"],
          environment: "node",
          // Los tests de integración comparten fixtures fijos en una base real local.
          fileParallelism: false,
          // Migra la base una vez por corrida; los archivos no repiten las migraciones (ver _bootstrap.ts).
          globalSetup: ["./tests/integration/global-setup.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      reporter: ["text"],
      include: ["src/lib/**/*.ts"],
      // Los adaptadores dependen del navegador y se cubren con pruebas E2E.
      exclude: [
        "src/lib/**/*.test.ts",
        "src/lib/supabase/**",
        "src/lib/auth.ts",
        "src/lib/sync/adaptadores/almacen-idb.ts",
        "src/lib/sync/canal.ts",
      ],
      thresholds: {
        lines: 80,
        branches: 70,
        functions: 90,
      },
    },
  },
});
