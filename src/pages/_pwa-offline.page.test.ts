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

  it("adopta la franja informativa Hanami, el token de marca y la acción primaria de reintento (T8/S2, D-112)", () => {
    expect(pagina).toContain('content="#2C3A8A"');
    expect(pagina).toContain("rounded-surface");
    expect(pagina).toContain("border-pending-accent");
    expect(pagina).toContain("text-ink");
    expect(pagina).toContain("BOTON_PRIMARIO");
  });
});
