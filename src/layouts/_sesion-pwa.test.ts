import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import ConsolaLayout from "./ConsolaLayout.astro";

describe("vencimiento de sesión en la PWA", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({
      name: "@astrojs/preact",
      entrypoint: "@astrojs/preact/client.js",
    });
  });

  it("lo transmite a html solo para las páginas PWA", async () => {
    const locals = { user: null, sesionExpiraEn: 1_900_000_000 } as App.Locals;
    const htmlPwa = await container.renderToString(ConsolaLayout, {
      props: { title: "PWA", pwa: true }, locals,
    });
    expect(htmlPwa).toContain('data-sesion-expira="1900000000"');
    expect(htmlPwa).toContain("data-sesion-vencida");
    expect(htmlPwa).toContain("data-contenido-sesion");
    const htmlConsola = await container.renderToString(ConsolaLayout, {
      props: { title: "Consola" }, locals,
    });
    expect(htmlConsola).not.toMatch(/<html[^>]*data-sesion-expira/);
    const htmlSinSesion = await container.renderToString(ConsolaLayout, {
      props: { title: "PWA", pwa: true }, locals: { user: null } as App.Locals,
    });
    expect(htmlSinSesion).not.toMatch(/<html[^>]*data-sesion-expira/);
  });
});
