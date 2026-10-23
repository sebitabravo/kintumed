import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import BarraSuperior from "./BarraSuperior.astro";

describe("BarraSuperior", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("muestra el título de la vista en el encabezado móvil", async () => {
    const html = await container.renderToString(BarraSuperior, {
      props: {
        title: "Gestión de cama",
        usuario: { email: "operadora@example.test", rol: "operadora" },
        enlaces: [{ href: "/consola", texto: "Inicio" }],
      },
    });

    expect(html).toContain('aria-label="Vista actual"');
    expect(html).toContain("Gestión de cama");
  });

  it("distingue la navegación móvil de la navegación de escritorio", async () => {
    const html = await container.renderToString(BarraSuperior, {
      props: {
        title: "Gestión de cama",
        usuario: { email: "operadora@example.test", rol: "operadora" },
        enlaces: [{ href: "/consola", texto: "Inicio" }],
      },
    });

    expect(html).toContain('aria-label="Navegación móvil"');
    expect(html).not.toContain('aria-label="Principal"');
  });
});
