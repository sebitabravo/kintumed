import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import { enlacesDeNavegacion } from "@/lib/vistas/navegacion";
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

  it.each([
    ["operadora", "/consola/solicitudes/nueva"],
    ["jefatura", "/consola/indicadores"],
  ] as const)("conserva los enlaces completos, en orden y con desplazamiento para %s", async (rol, ruta) => {
    const enlaces = enlacesDeNavegacion(rol);
    const html = await container.renderToString(BarraSuperior, {
      props: { usuario: { email: `${rol}@example.test`, rol }, enlaces },
      request: new Request(`http://localhost:4321${ruta}`),
    });

    const nav = html.match(/<nav\b[^>]*aria-label="Navegación móvil"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(nav.match(/^<nav[^>]*>/)?.[0]).toContain("overflow-x-auto");
    const links = Array.from(nav.matchAll(/<a\b[^>]*data-nav-href="([^"]+)"[^>]*>/g));
    const visibleHrefs = enlaces.filter(({ href }) => href !== "/logout").map(({ href }) => href);
    expect(links.map(([, href]) => href)).toEqual(visibleHrefs);
    for (const [tag] of links) {
      const classes = tag.match(/\bclass="([^"]*)"/)?.[1].split(/\s+/);
      expect(classes).toEqual(expect.arrayContaining(["min-h-11", "shrink-0", "whitespace-nowrap", "snap-center"]));
      expect(classes).toContain("focus-visible:ring-2");
    }
    expect(links.filter(([tag]) => tag.includes('aria-current="page"')).map(([, href]) => href)).toEqual([ruta]);
    expect(html).not.toContain("<summary");
    expect(html).not.toContain("<details");
  });

  it("muestra la entrada de Ayuda con su icono para un rol con navegación mínima", async () => {
    const html = await container.renderToString(BarraSuperior, {
      props: {
        usuario: { email: "tripulacion@example.test", rol: "tripulacion" },
        enlaces: enlacesDeNavegacion("tripulacion"),
      },
      request: new Request("http://localhost:4321/pwa"),
    });

    expect(html).toContain('data-nav-href="/manual"');
    expect(html).toContain("Ayuda");
  });

  it("da a la tripulación cuatro accesos del mismo tamaño, incluido Salir", async () => {
    const html = await container.renderToString(BarraSuperior, {
      props: {
        usuario: { email: "tripulacion@example.test", rol: "tripulacion" },
        enlaces: enlacesDeNavegacion("tripulacion"),
      },
      request: new Request("http://localhost:4321/pwa"),
    });
    const clases = Array.from(html.matchAll(/<a\b[^>]*>/g)).map(([tag]) => tag.match(/\bclass="([^"]*)"/)?.[1]);

    expect(clases).toHaveLength(4);
    expect(new Set(clases).size).toBe(1);
    expect(clases[0]?.split(/\s+/)).toEqual(expect.arrayContaining(["flex-1", "min-h-11"]));
  });

  it("reserva el nombre del rol para lectores de pantalla y mantiene el cierre de sesión de 44 px", async () => {
    const html = await container.renderToString(BarraSuperior, {
      props: {
        usuario: { email: "operadora@example.test", rol: "operadora" },
        enlaces: enlacesDeNavegacion("operadora"),
      },
    });

    expect(html).toMatch(/<span class="sr-only">\s*Operadora\s*<\/span>/);
    expect(html.match(/Operadora/g)).toHaveLength(1);
    expect(html.match(/<a[^>]*href="\/logout"/g)).toHaveLength(1);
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

  it("muestra la entrada de Ayuda con su icono para un rol con navegación mínima", async () => {
    const html = await container.renderToString(BarraLateral, {
      props: {
        usuario: { email: "tripulacion@example.test", rol: "tripulacion" },
        enlaces: enlacesDeNavegacion("tripulacion"),
      },
      request: new Request("http://localhost:4321/pwa"),
    });

    expect(html).toContain('data-nav-href="/manual"');
    expect(html).toContain("Ayuda");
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
