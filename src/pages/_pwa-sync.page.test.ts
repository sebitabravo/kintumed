import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import ConsolaLayout from "@/layouts/ConsolaLayout.astro";

const ACTOR_ID = "550e8400-e29b-41d4-a716-446655440001";

describe("indicador de cola offline en la PWA (KIN-017)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({
      name: "@astrojs/preact",
      entrypoint: "@astrojs/preact/client.js",
    });
  });

  const render = (pwa: boolean) =>
    container.renderToString(ConsolaLayout, {
      props: { title: "Atenciones", pwa },
      locals: {
        user: { id: ACTOR_ID, rol: "tripulacion", email: "tripulacion@kintumed.local" },
      } as unknown as App.Locals,
    });

  it("muestra el indicador de la cola solo en la PWA y parte revisando pendientes", async () => {
    const html = await render(true);

    expect(html).toContain("data-indicador-cola");
    expect(html).toContain('role="status"');
    expect(html).toContain("Revisando eventos pendientes.");
  });

  it("no muestra el indicador en la consola de escritorio", async () => {
    const html = await render(false);

    expect(html).not.toContain("data-indicador-cola");
  });
});
