import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pagina = readFileSync(new URL("./pwa/sin-conexion.astro", import.meta.url), "utf8");

describe("fallback estático de la PWA", () => {
  it("es prerenderizado, independiente del layout de sesión y explica cómo reconectar", () => {
    expect(pagina).toContain("export const prerender = true");
    expect(pagina).not.toContain("BaseLayout");
    expect(pagina).not.toContain("purgarPaginasPwa");
    expect(pagina).toContain("Sin conexión y sin copia vigente. Conectate a la red para ver esta ficha.");
  });
});
