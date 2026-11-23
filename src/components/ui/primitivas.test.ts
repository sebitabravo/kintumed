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
    expect(html).toContain("data-revelar");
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

  it("delimita el aviso con el acento de su tono", async () => {
    const info = await container.renderToString(Aviso, { props: { tono: "info" }, slots: { default: "A" } });
    const exito = await container.renderToString(Aviso, { props: { tono: "exito" }, slots: { default: "A" } });
    const alerta = await container.renderToString(Aviso, { props: { tono: "alerta" }, slots: { default: "A" } });
    const error = await container.renderToString(Aviso, { props: { tono: "error" }, slots: { default: "A" } });

    expect(info).toContain("border-active-accent");
    expect(info).toContain("bg-active-background");
    expect(exito).toContain("border-finished-accent");
    expect(alerta).toContain("border-pending-accent");
    expect(error).toContain("border-alert-accent");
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

  it("alinea el vacío a la izquierda con el icono a la par del texto", async () => {
    const html = await container.renderToString(Vacio, {
      props: { titulo: "Sin atenciones", descripcion: "Sin nada asignado." },
    });

    expect(html).toContain("items-start");
    expect(html).toContain("text-left");
    // El contenedor del icono centra su contenido propio; el bloque completo queda alineado a la izquierda.
    expect(html).toMatch(/<div class="flex max-w-xl[^"]*items-start/);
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
