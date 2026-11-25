import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import ManualPage from "./manual.astro";
import { esRutaPublica } from "../middleware";
import { SECCIONES_MANUAL } from "../manual/contenido";

// Página /manual (T2/S6): índice agrupado por rol, buscador y textos reales de la cola.
// El contenido vive en src/manual/contenido.ts; aquí solo se verifica que la página lo usa.

const contenidoPrincipal = (html: string): string => html.split("<main")[1]?.split("</main>")[0] ?? "";
const HEX_EN_LINEA = /#[0-9a-fA-F]{3,8}\b/;

describe("página del manual de usuario /manual (T2)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  const renderManual = () => container.renderToString(ManualPage, { request: new Request("http://localhost:4321/manual") });

  it("expone un ancla por cada sección del módulo", async () => {
    const html = await renderManual();
    expect(SECCIONES_MANUAL).toHaveLength(18);
    for (const seccion of SECCIONES_MANUAL) {
      expect(html).toContain(`id="${seccion.id}"`);
    }
    expect(html.match(/data-seccion-manual\s/g)).toHaveLength(18);
  });

  it("muestra el índice agrupado por rol y el campo de búsqueda", async () => {
    const html = await renderManual();
    for (const grupo of ["Acceso", "Consola de solicitudes", "Gestión y administración", "PWA de tripulación"]) {
      expect(html).toContain(grupo);
    }
    expect(html).toContain("Modo sin conexión");
    expect(html).toContain('aria-label="Índice del manual"');
    expect(html).toContain('id="busqueda-manual"');
    expect(html).toContain("Buscar en el manual");
    expect(html).toContain('id="resultado-busqueda-manual"');
  });

  it("la sección de conexión incluye los textos reales de la cola que vienen del módulo", async () => {
    const html = await renderManual();
    const conexion = SECCIONES_MANUAL.find((seccion) => seccion.id === "conexion-sin-internet");
    expect(conexion).toBeDefined();
    const cuerpo = [...conexion!.pasos, conexion!.parrafo].join("\n");
    for (const texto of [
      "Reintentar ahora",
      "2 eventos pendientes de sincronizar",
      "Sin eventos pendientes de sincronizar.",
      "Sin conexión: se reintentará al recuperar la red.",
    ]) {
      expect(cuerpo).toContain(texto);
      expect(html).toContain(texto);
    }
  });

  it("ofrece volver al inicio y avisa que el contenido está en MANUAL_USUARIO.md", async () => {
    const html = await renderManual();
    expect(html).toContain("Manual de usuario");
    expect(html).toContain('href="/"');
    expect(html).toContain("Volver al inicio");
    expect(html).toContain("MANUAL_USUARIO.md");
  });

  it("no introduce hex en línea", async () => {
    expect(contenidoPrincipal(await renderManual())).not.toMatch(HEX_EN_LINEA);
  });

  it("la página declara prerender", async () => {
    const fuente = readFileSync(new URL("./manual.astro", import.meta.url), "utf8");
    expect(fuente).toContain("export const prerender = true");
  });

  // T3 la resuelve: /manual debe ser pública en el middleware para que el prerender no salga
  // como redirección a /login y el precache del SW guarde el contenido real.
  it("es ruta pública para que el prerender sirva el contenido", async () => {
    expect(esRutaPublica("/manual")).toBe(true);
    expect(esRutaPublica("/manual/")).toBe(true);
  });
});
