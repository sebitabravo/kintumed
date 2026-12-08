import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import Pagina404 from "./404.astro";
import Pagina500 from "./500.astro";

describe("páginas de error personalizadas (404 y 500)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("404 muestra guía clara, referencia de petición y retorno según el rol", async () => {
    const respuesta = await container.renderToResponse(Pagina404, {
      request: new Request("http://localhost:4321/consola/no-existe"),
      locals: {
        user: { id: "u-1", rol: "operadora", email: "op@kintumed.test", user: {} },
        idPeticion: "req-404-abc",
      } as unknown as App.Locals,
    });
    const html = await respuesta.text();

    expect(respuesta.status).toBe(404);
    expect(html).toContain("Página no encontrada");
    expect(html).toContain("req-404-abc");
    expect(html).toContain('href="/consola"');
    expect(html).toContain("Reportar problema");
  });

  it("500 nunca expone mensajes ni trazas de error internas y ofrece soporte con referencia", async () => {
    const secretoInterno = "POSTGRES_PASSWORD_INTERNO_NO_FILTRAR";
    const respuesta = await container.renderToResponse(Pagina500, {
      request: new Request("http://localhost:4321/consola/fallo"),
      props: { error: new Error(secretoInterno) },
      locals: {
        user: null,
        idPeticion: "req-500-xyz",
      } as unknown as App.Locals,
    });
    const html = await respuesta.text();

    expect(respuesta.status).toBe(500);
    expect(html).toContain("No se pudo completar la solicitud");
    expect(html).toContain("req-500-xyz");
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/estado"');
    expect(html).toContain("Reportar problema");
    expect(html).not.toContain(secretoInterno);
  });
});
