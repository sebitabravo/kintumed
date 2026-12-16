import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import InicioPage from "./index.astro";
import ConsolaInicioPage from "./consola/index.astro";

// Port visual Hanami de la portada (/) y del arranque de consola (/consola): T3/S2 y S4.
// Estructura y vocabulario publicado; sin cambios de comportamiento ni consultas nuevas.

const AUDITOR = { id: "usr-auditor", rol: "auditor", email: "auditor@kintumed.local" };
const OPERADORA = { id: "usr-operadora", rol: "operadora", email: "operadora@kintumed.local" };

// El hex en línea se controla dentro de <main>: BaseLayout publica theme-color fuera de esta
// superficie y no es parte de este port.
const contenidoPrincipal = (html: string): string => html.split("<main")[1]?.split("</main>")[0] ?? "";
const HEX_EN_LINEA = /#[0-9a-fA-F]{3,8}\b/;

describe("port visual Hanami de / y /consola (T3)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  const renderInicio = () =>
    container.renderToString(InicioPage, { request: new Request("http://localhost:4321/") });

  const renderConsola = (usuario: Record<string, string> | null) =>
    container.renderToString(ConsolaInicioPage, {
      request: new Request("http://localhost:4321/consola"),
      locals: (usuario ? { user: usuario } : {}) as unknown as App.Locals,
    });

  it("la portada revela su título y entra en bloques escalonados", async () => {
    const html = await renderInicio();
    expect(html).toContain("Kintumed");
    expect(html).toContain("Coordinación y trazabilidad de traslados de pacientes.");
    expect(html).toContain("titulo-revela");
    expect(html).toContain("data-revelar");
    expect(html).toContain("bloque bloque-1");
    expect(html).toContain("bloque bloque-2");
  });

  it("la portada anónima ofrece el acceso con una tarjeta interactiva enlazada a /login", async () => {
    const html = await renderInicio();
    expect(html).toContain("tarjeta-interactiva");
    expect(html).toContain("Iniciar sesión");
    expect(html).toContain('href="/login"');
  });

  it("la portada anónima ofrece la ayuda con una segunda tarjeta hacia /manual", async () => {
    const html = await renderInicio();
    expect(html).toContain("Ayuda / Manual");
    expect(html).toContain("Consultar el manual de uso del sistema.");
    expect(html).toContain('href="/manual"');
    expect(html.match(/tarjeta-interactiva/g)).toHaveLength(2);
  });

  it("la portada pública no reserva la columna de la navegación autenticada", async () => {
    const html = await renderInicio();
    expect(html).not.toMatch(/<div class="[^"]*min-h-screen[^"]*consola-shell/);
  });

  it("la portada autenticada no vuelve a ofrecer el acceso a /login pero conserva la ayuda", async () => {
    const html = await container.renderToString(InicioPage, {
      request: new Request("http://localhost:4321/"),
      locals: { user: AUDITOR } as unknown as App.Locals,
    });
    expect(html).toContain("Coordinación y trazabilidad de traslados de pacientes.");
    expect(html).not.toContain('href="/login"');
    expect(html).toContain("Ayuda / Manual");
    expect(html).toContain('href="/manual"');
  });

  it("la portada autenticada ofrece volver a la vista del rol", async () => {
    const html = await container.renderToString(InicioPage, {
      request: new Request("http://localhost:4321/"),
      locals: { user: OPERADORA } as unknown as App.Locals,
    });
    expect(contenidoPrincipal(html)).toContain('href="/consola/solicitudes"');
    expect(html).toContain("Ir a mi inicio");
  });

  it("el arranque de consola revela el título y escalona el encabezado y los accesos", async () => {
    const html = await renderConsola(AUDITOR);
    expect(html).toContain("Coordinación de traslados");
    expect(html).toContain("titulo-revela");
    expect(html).toContain("data-revelar");
    expect(html).toContain('class="bloque bloque-3"');
    expect(html).toContain("bloque bloque-4");
  });

  it("presenta al auditor sus dos accesos como acciones y omite el aviso obsoleto", async () => {
    const html = contenidoPrincipal(await renderConsola(AUDITOR));
    expect(html).toContain('aria-label="Accesos de su rol"');
    expect(html).toContain('href="/consola/solicitudes"');
    expect(html).toContain('href="/consola/exportacion"');
    expect(html.match(/tarjeta-interactiva/g)).toHaveLength(2);
    expect(html).not.toContain('href="/admin/auditoria"');
    expect(html).not.toContain("Esta vista aún no está disponible");
    expect(html).not.toContain("KIN-029");
  });

  it("ni la portada ni el arranque introducen hex en línea", async () => {
    const html = await renderConsola(AUDITOR);
    expect(contenidoPrincipal(html)).not.toMatch(HEX_EN_LINEA);
    const portada = await renderInicio();
    expect(contenidoPrincipal(portada)).not.toMatch(HEX_EN_LINEA);
  });

  it("conserva la redirección inmediata de los roles con vista asignada", async () => {
    const respuesta = await container.renderToResponse(ConsolaInicioPage, {
      request: new Request("http://localhost:4321/consola"),
      locals: { user: OPERADORA } as unknown as App.Locals,
    });
    expect(respuesta.headers.get("location")).toBe("/consola/solicitudes");
  });

  it("conserva el arranque sin sesión: solo hero, sin estado pendiente ni accesos", async () => {
    const html = await renderConsola(null);
    expect(html).toContain("Coordinación de traslados");
    expect(html).not.toContain("Esta vista aún no está disponible");
    expect(html).not.toContain("Accesos disponibles");
  });
});
