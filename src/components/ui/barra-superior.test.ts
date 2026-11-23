import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import BarraLateral from "./BarraLateral.astro";
import BarraSuperior from "./BarraSuperior.astro";

// El port Hanami reemplaza el menú hamburguesa de `<details>` por la franja superior con desplazamiento
// horizontal (plan ODD hanami-visual-port, T1/S2-S3); las pruebas del botón de menú quedan sustituidas.
describe("BarraSuperior", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("muestra solo el isotipo sin texto Kintumed ni título de sección en la barra móvil", async () => {
    const html = await container.renderToString(BarraSuperior, {
      props: {
        title: "Gestión de cama",
        usuario: { email: "operadora@example.test", rol: "operadora" },
        enlaces: [{ href: "/consola", texto: "Inicio" }],
      },
    });

    expect(html).toContain('data-simbolo-ruta="marca"');
    expect(html).not.toContain("Kintumed");
    expect(html).not.toContain('aria-label="Vista actual"');
    expect(html).not.toContain("data-titulo-vista");
    expect(html).not.toContain("Gestión de cama");
  });

  it("presenta la navegación como franja horizontal con desplazamiento y objetivos de 44 px", async () => {
    const html = await container.renderToString(BarraSuperior, {
      props: {
        usuario: { email: "operadora@example.test", rol: "operadora" },
        enlaces: [{ href: "/consola", texto: "Inicio" }],
      },
    });

    expect(html).toContain('aria-label="Navegación móvil"');
    expect(html).toMatch(
      /<nav[^>]*(?:overflow-x-auto[^>]*aria-label="Navegación móvil"|aria-label="Navegación móvil"[^>]*overflow-x-auto)/,
    );
    expect(html).toMatch(/<a[^>]*data-nav-href="\/consola"[^>]*min-h-11/);
    expect(html).toContain("whitespace-nowrap");
    expect(html).not.toContain("<summary");
    expect(html).not.toContain("<details");
  });

  it("mantiene el rol visible y el cierre de sesión accesible como control de solo icono de 44 px", async () => {
    const html = await container.renderToString(BarraSuperior, {
      props: {
        usuario: { email: "operadora@example.test", rol: "operadora" },
        enlaces: [{ href: "/consola", texto: "Inicio" }],
      },
    });

    expect(html).toContain("Operadora");
    expect(html).toMatch(/<a[^>]*href="\/logout"[^>]*size-11/);
    expect(html).toContain('title="Cerrar sesión"');
    expect(html).toContain('<span class="sr-only">Cerrar sesión</span>');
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

describe("BarraLateral", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("renderiza navegación accesible, marca activa, perfil y cierre de sesión con objetivo de 44 px", async () => {
    const html = await container.renderToString(BarraLateral, {
      props: {
        usuario: { email: "operadora@example.test", rol: "operadora" },
        enlaces: [
          { href: "/consola", texto: "Bandeja" },
          { href: "/consola/solicitudes/nueva", texto: "Nueva solicitud" },
        ],
      },
      request: new Request("http://localhost:4321/consola"),
    });

    expect(html).toContain('aria-label="Navegación de escritorio"');
    expect(html).not.toContain("data-indicador-nav");
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("OP");
    expect(html).toContain("Operadora");
    expect(html).toMatch(/<a[^>]*href="\/logout"[^>]*min-h-11/);
    expect(html).not.toContain(">Navegación<");
    expect(html).not.toContain("Traslados de pacientes");
    expect(html).toContain('role="separator"');
    expect(html).toContain('aria-orientation="vertical"');
    expect(html).toContain('aria-valuemin="76"');
    expect(html).toContain('aria-valuemax="360"');
    expect(html).toContain('aria-valuenow="256"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Cambiar ancho de la barra lateral"');
    expect(html).toContain("data-sidebar-texto");
    expect(html).toContain('title="Bandeja"');
    expect(html).toContain('title="Cerrar sesión"');
    expect(html).toMatch(/data-sidebar-contenido[^>]*overflow-x-hidden/);
    expect(html).toMatch(/data-sidebar-pie[^>]*overflow-x-hidden/);
    expect(html).toMatch(/<span data-sidebar-texto[^>]*whitespace-nowrap[^>]*>Cerrar sesión<\/span>/);
  });
});
