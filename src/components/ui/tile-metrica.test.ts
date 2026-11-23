import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import TileMetrica from "./TileMetrica.astro";

describe("TileMetrica", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("presenta la métrica con etiqueta, cifra tabular y detalle opcional", async () => {
    const html = await container.renderToString(TileMetrica, {
      props: { etiqueta: "Solicitudes activas", valor: "12", detalle: "3 ingresadas hoy" },
    });

    expect(html).toContain("Solicitudes activas");
    expect(html).toContain("12");
    expect(html).toContain("tabular-nums");
    expect(html).toContain("3 ingresadas hoy");
  });

  it("usa la superficie de tarjeta con borde decorativo y sin valores fuera de los tokens", async () => {
    const html = await container.renderToString(TileMetrica, { props: { etiqueta: "En curso", valor: "4" } });

    expect(html).toContain("rounded-surface");
    expect(html).toContain("border-hairline");
    expect(html).not.toContain("border-brand");
  });
});
