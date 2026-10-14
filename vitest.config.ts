/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// getViteConfig aplica la config de Astro (alias de tsconfig, plugins .astro) para el Container API.
export default getViteConfig({
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    environment: "node",
  },
});
