import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { CAMPO } from "./clases";
import Aviso from "./Aviso.astro";
import EncabezadoPagina from "./EncabezadoPagina.astro";
import Paginacion from "./Paginacion.astro";
import Vacio from "./Vacio.astro";
import VistaAdaptable from "./VistaAdaptable.astro";

const hojaGlobal = readFileSync(new URL("../../styles/global.css", import.meta.url), "utf8");

describe("primitivas compartidas", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("declara en global.css los tokens de hover y pulsado de campos (DESIGN.md, Colors)", () => {
    for (const token of[
      "--color-input-border-hover: #2c3a8a",
      "--color-input-background-hover: #e8ebf9",
      "--color-input-border-pressed: #1f2a68",
      "--color-input-background-pressed: #e8ebf9",
    ]) {
      expect(hojaGlobal).toContain(token);
    }
  });

  it("CAMPO aplica hover y pulsado con tokens documentados y conserva reposo, forma y foco", () => {
    expect(CAMPO).toContain("hover:border-input-border-hover");
    expect(CAMPO).toContain("hover:bg-input-background-hover");
    expect(CAMPO).toContain("active:border-input-border-pressed");
    expect(CAMPO).toContain("active:bg-input-background-pressed");
    // Comportamiento previo intacto: tamaño, radio, borde y fondo de reposo y anillo de foco.
    expect(CAMPO).toContain("min-h-11");
    expect(CAMPO).toContain("rounded-control");
    expect(CAMPO).toContain("border-input-border bg-canvas");
    expect(CAMPO).toContain("focus-visible:ring-2 focus-visible:ring-focus");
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
    // Un solo banner por página: el encabezado de página no emite un segundo <header> (landmark único).
    expect(html).not.toContain("<header");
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

  it("presenta los controles de paginación como píldoras Hanami con foco visible (T10a/S2)", async () => {
    const html = await container.renderToString(Paginacion, {
      props: { pagina: 2, totalPaginas: 3, ruta: "/admin/usuarios" },
    });

    expect(html.match(/rounded-pill/g)).toHaveLength(2);
    expect(html).toContain("hover:border-brand hover:bg-brand-soft");
    expect(html.replaceAll(/\s+/g, " ")).toContain("focus-visible:ring-2 focus-visible:ring-focus");
  });

  it("envuelve la tabla de escritorio con el entorno Hanami de tabla densa (T10a/S2)", async () => {
    const html = await container.renderToString(VistaAdaptable, {
      slots: { escritorio: "<table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>" },
    });
    const envoltorio = (html.match(/<div data-vista-adaptable="escritorio" class="([^"]*)"/)?.[1] ?? "").replaceAll(
      "&amp;",
      "&",
    );

    expect(envoltorio).toContain("hidden md:block");
    // Filas de 48 px con alineación media (DESIGN.md, Tablas e inbox; FILA_TABLA).
    expect(envoltorio).toContain("[&_tr]:h-12");
    expect(envoltorio).toContain("[&_tr]:align-middle");
    // Filetes verticales de hairline entre columnas.
    expect(envoltorio).toContain("[&_th+th]:border-l [&_th+th]:border-l-hairline");
    expect(envoltorio).toContain("[&_td+td]:border-l [&_td+td]:border-l-hairline");
    // Cifras tabulares y hover de fila brand-soft con transición de color.
    expect(envoltorio).toContain("tabular-nums");
    expect(envoltorio).toContain("[&_tbody_tr]:transition-colors");
    expect(envoltorio).toContain("[&_tbody_tr:hover]:bg-brand-soft");
  });

  it("convierte la región con scroll horizontal en región enfocable y con nombre accesible", async () => {
    const html = await container.renderToString(VistaAdaptable, {
      props: { claseEscritorio: "overflow-x-auto", nombreRegion: "Registros de auditoría de accesos" },
      slots: { escritorio: "<table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>" },
    });
    const apertura = html.match(/<div data-vista-adaptable="escritorio"([\s\S]*?)>/)?.[1] ?? "";

    expect(apertura).toContain('role="region"');
    expect(apertura).toContain('tabindex="0"');
    expect(apertura).toContain('aria-label="Registros de auditoría de accesos"');
    expect(apertura).toContain("focus-visible:outline-2");
    expect(apertura).toContain("focus-visible:outline-focus");
  });

  it("sin scroll horizontal no agrega región ni tabindex al envoltorio", async () => {
    const html = await container.renderToString(VistaAdaptable, {
      slots: { escritorio: "<table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>" },
    });
    const apertura = html.match(/<div data-vista-adaptable="escritorio"([\s\S]*?)>/)?.[1] ?? "";

    expect(apertura).not.toContain("tabindex");
    expect(apertura).not.toContain('role="region"');
    expect(apertura).not.toContain("aria-label");
  });

  it("permite conservar las tarjetas en tableta cuando la tabla requiere más espacio", async () => {
    const html = await container.renderToString(VistaAdaptable, {
      props: { escritorioDesde: "lg" },
      slots: { escritorio: "<table></table>", movil: "<ul><li>Tarjeta</li></ul>" },
    });
    expect(html).toMatch(/data-vista-adaptable="escritorio" class="hidden lg:block/);
    expect(html).toMatch(/data-vista-adaptable="movil" class="lg:hidden/);
  });

  it("mantiene intacta la transformación a tarjetas en móvil (T10a/S2)", async () => {
    const html = await container.renderToString(VistaAdaptable, {
      props: { claseEscritorio: "clase-propia-escritorio", claseMovil: "clase-propia-movil" },
      slots: { escritorio: "<table></table>", movil: "<ul><li>Tarjeta</li></ul>" },
    });
    const movil = html.match(/<div data-vista-adaptable="movil" class="([^"]*)"/)?.[1] ?? "";

    expect(html).toContain("clase-propia-escritorio");
    expect(movil).toContain("md:hidden");
    expect(movil).toContain("clase-propia-movil");
    // El entorno de tabla densa no se filtra a la lista de tarjetas.
    expect(movil).not.toContain("h-12");
    expect(movil).not.toContain("bg-brand-soft");
    expect(html).toContain("<li>Tarjeta</li>");
  });
});
