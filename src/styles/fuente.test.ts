import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const globalStyles = readFileSync(new URL("./global.css", import.meta.url), "utf8");
const baseLayout = readFileSync(new URL("../layouts/BaseLayout.astro", import.meta.url), "utf8");

describe("carga Source Sans 3 desde el paquete local y la usa como fuente de la interfaz", () => {
  it("prioriza Source Sans 3 Variable en el tema y carga el paquete en BaseLayout", () => {
    const themeBlock = globalStyles.match(/@theme\s*\{([\s\S]*?)\}/)?.[1];

    expect(themeBlock).toMatch(/--font-sans:\s*"Source Sans 3 Variable"\s*,/);
    expect(baseLayout).toContain('import "@fontsource-variable/source-sans-3";');
  });
});
