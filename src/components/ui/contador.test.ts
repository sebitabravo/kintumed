import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import Contador from "./Contador.astro";

describe("Contador", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("deja el valor final visible y disponible para lectores de pantalla", async () => {
    const html = await container.renderToString(Contador, { props: { valor: 1234 } });

    expect(html).toContain('data-valor="1234"');
    expect(html).toContain("1.234");
    expect(html).toContain('class="sr-only"');
  });
});
