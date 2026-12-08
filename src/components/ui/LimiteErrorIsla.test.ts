import { h } from "preact";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { describe, expect, it } from "vitest";
import LimiteErrorIsla from "./LimiteErrorIsla";

function Envoltorio() {
  return h(LimiteErrorIsla, { nombreSeccion: "la bandeja" }, h("p", null, "Contenido operativo"));
}

describe("LimiteErrorIsla", () => {
  it("renderiza el contenido hijo normalmente cuando no hay errores", async () => {
    const container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });

    const html = await container.renderToString(
      Envoltorio as unknown as Parameters<typeof container.renderToString>[0],
    );
    expect(html).toContain("Contenido operativo");
    expect(html).not.toContain("No se pudo mostrar");
  });

  it("activa el estado de recuperación al capturar un error en tiempo de render", () => {
    expect(LimiteErrorIsla.getDerivedStateFromError()).toEqual({ fallo: true });
    const instancia = new LimiteErrorIsla({ nombreSeccion: "la FAT", children: null });
    instancia.state = { fallo: true };
    const arbol = instancia.render() as { props?: { role?: string } };
    expect(arbol?.props?.role).toBe("alert");
  });
});
