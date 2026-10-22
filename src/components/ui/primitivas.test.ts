import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import Aviso from "./Aviso.astro";
import EncabezadoPagina from "./EncabezadoPagina.astro";
import Paginacion from "./Paginacion.astro";
import Vacio from "./Vacio.astro";

describe("primitivas compartidas", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("renderiza el encabezado como un h1 con descripción y acciones", async () => {
    const html = await container.renderToString(EncabezadoPagina, {
      props: { titulo: "Solicitudes", descripcion: "Solicitudes pendientes." },
      slots: { default: '<a href="/consola/solicitudes/nueva">Crear solicitud</a>' },
    });

    expect(html).toContain("<h1");
    expect(html).toContain("Solicitudes pendientes.");
    expect(html).toContain('href="/consola/solicitudes/nueva"');
  });

  it("asigna regiones de estado según el tono del aviso", async () => {
    const info = await container.renderToString(Aviso, {
      props: { tono: "info" },
      slots: { default: "Cambios guardados." },
    });
    const error = await container.renderToString(Aviso, {
      props: { tono: "error" },
      slots: { default: "Verifique los datos ingresados." },
    });

    expect(info).toContain('role="status"');
    expect(info).toContain("Cambios guardados.");
    expect(error).toContain('role="alert"');
    expect(error).toContain("Verifique los datos ingresados.");
  });

  it("explica el estado vacío y ofrece la próxima acción recibida por slot", async () => {
    const html = await container.renderToString(Vacio, {
      props: { titulo: "No hay solicitudes", descripcion: "Aparecerán al registrarlas." },
      slots: { default: '<a href="/consola/solicitudes/nueva">Crear solicitud</a>' },
    });

    expect(html).toContain("No hay solicitudes");
    expect(html).toContain("Aparecerán al registrarlas.");
    expect(html).toContain("Crear solicitud");
  });

  it("mantiene enlaces textuales y objetivos táctiles en la paginación", async () => {
    const html = await container.renderToString(Paginacion, {
      props: { pagina: 2, totalPaginas: 3, ruta: "/admin/usuarios", parametros: { busqueda: "sintética" } },
    });

    expect(html).toContain('aria-label="Paginación"');
    expect(html).toContain("Página 2 de 3");
    expect(html).toMatch(/<p[^>]*tabular-nums[^>]*>[\s\S]*?Página 2 de 3/);
    expect(html).toContain("Página anterior");
    expect(html).toContain("Página siguiente");
    expect(html.match(/min-h-11/g)).toHaveLength(2);
    expect(html).toContain("busqueda=sint%C3%A9tica");
  });
});
