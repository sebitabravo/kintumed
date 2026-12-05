import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import AvisoNoClinico from "@/components/ui/AvisoNoClinico.astro";
import BaseLayout from "@/layouts/BaseLayout.astro";
import { AVISO_NO_CLINICO } from "@/lib/aviso";

describe("AvisoNoClinico (RF-21, D-122)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("renderiza el aviso como nota con el texto exacto y sin forma de cerrarlo", async () => {
    const html = await container.renderToString(AvisoNoClinico);
    expect(html).toContain('role="note"');
    expect(html).toContain(AVISO_NO_CLINICO);
    expect(html).not.toMatch(/<button/i);
  });

  it("BaseLayout lo muestra en toda vista, junto al contenido", async () => {
    const html = await container.renderToString(BaseLayout, {
      props: { title: "Prueba" },
      slots: { default: "<main>contenido</main>" },
    });
    expect(html).toContain(AVISO_NO_CLINICO);
    expect(html).toContain("<main>contenido</main>");
  });
});
