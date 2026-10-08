import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import BannerNoClinico from "@/components/ui/BannerNoClinico.astro";
import ConsolaLayout from "@/layouts/ConsolaLayout.astro";
import PwaLayout from "@/layouts/PwaLayout.astro";
import Index from "@/pages/index.astro";
import { AVISO_NO_CLINICO } from "@/lib/aviso";

describe("non-clinical banner (RF-21)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("renders the banner with role=note and the exact text", async () => {
    const html = await container.renderToString(BannerNoClinico);
    expect(html).toContain('role="note"');
    expect(html).toContain(AVISO_NO_CLINICO);
  });

  it.each([
    ["ConsolaLayout", ConsolaLayout],
    ["PwaLayout", PwaLayout],
  ])("%s renders the banner next to the slot content", async (_name, Layout) => {
    const html = await container.renderToString(Layout, {
      props: { title: "Prueba" },
      slots: { default: "<main>contenido</main>" },
    });
    expect(html).toContain('role="note"');
    expect(html).toContain(AVISO_NO_CLINICO);
    expect(html).toContain("<main>contenido</main>");
  });

  it("renders the banner in the index page", async () => {
    const html = await container.renderToString(Index);
    expect(html).toContain('role="note"');
    expect(html).toContain(AVISO_NO_CLINICO);
  });
});
