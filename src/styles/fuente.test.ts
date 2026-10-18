import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const globalStyles = readFileSync(new URL("./global.css", import.meta.url), "utf8");
const baseLayout = readFileSync(new URL("../layouts/BaseLayout.astro", import.meta.url), "utf8");

describe("carga Inter desde el paquete local y la usa como fuente de la interfaz", () => {
  it("prioriza Inter Variable en el tema y carga el paquete en BaseLayout", () => {
    const themeBlock = globalStyles.match(/@theme\s*\{([\s\S]*?)\}/)?.[1];

    expect(themeBlock).toMatch(/--font-sans:\s*"Inter Variable"\s*,/);
    expect(baseLayout).toContain('import "@fontsource-variable/inter";');
  });
});
