import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pagina = readFileSync(new URL("./pwa/sin-conexion.astro", import.meta.url), "utf8");

describe("fallback estático de la PWA", () => {
  it("es prerenderizado, independiente del layout de sesión y explica cómo reconectar", () => {
    expect(pagina).toContain("export const prerender = true");
    expect(pagina).not.toContain("BaseLayout");
    expect(pagina).not.toContain("purgarPaginasPwa");
    expect(pagina).toContain("Esta ficha no tiene una copia vigente. Conecte el dispositivo a una red e intente nuevamente.");
  });

  it("adopta la franja informativa Hanami, el token de marca y la acción primaria de reintento (T8/S2, D-112)", () => {
    expect(pagina).toContain('content="#2C3A8A"');
    expect(pagina).toContain("${TARJETA}");
    expect(pagina).toContain('<Aviso tono="alerta" rol="note">');
    expect(pagina).toContain("text-ink");
    expect(pagina).toContain("BOTON_PRIMARIO");
    expect(pagina).toContain('id="reintentar-conexion"');
    expect(pagina).toContain("reintentar.href = location.origin + location.pathname + location.search");
    expect(pagina).not.toContain("flex-1 flex-col justify-center");
  });
});
