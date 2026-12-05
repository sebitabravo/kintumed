import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import ManualPage from "./manual.astro";
import { esRutaPublica } from "../middleware";
import { BLOQUES_MANUAL, ETIQUETA_ROL_MANUAL, SECCIONES_MANUAL } from "../manual/contenido";
import { ANILLO_FOCO } from "../components/ui/clases";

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
    expect(SECCIONES_MANUAL).toHaveLength(27);
    for (const seccion of SECCIONES_MANUAL) {
      expect(html).toContain(`id="${seccion.id}"`);
    }
    // Las secciones más el glosario, que también es un bloque buscable.
    expect(html.match(/data-seccion-manual\s/g)).toHaveLength(BLOQUES_MANUAL.length);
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

  it("aplica el anillo de foco compartido al índice móvil", async () => {
    const html = await renderManual();
    const resumen = html.match(/<summary\b[^>]*>\s*Índice del manual\s*<\/summary>/)?.[0];

    expect(resumen).toContain(ANILLO_FOCO);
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

// Cableado de los filtros (T2/S6): la lógica pura vive en src/manual/busqueda.ts y se prueba
// en node (busqueda.test.ts); aquí se verifica que la página la consuma desde un <script>
// empaquetado —nunca is:inline— y que el resaltado solo pueda crear <mark> con nodos de texto.

describe("filtros del manual: cableado de la página (T2/S6)", () => {
  let container: AstroContainer;
  let html: string;
  let fuente: string;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
    html = await container.renderToString(ManualPage, {
      request: new Request("http://localhost:4321/manual"),
    });
    fuente = readFileSync(new URL("./manual.astro", import.meta.url), "utf8");
  });

  it("usa una columna de índice unos 40 px más ancha", () => {
    expect(html).toContain("lg:grid-cols-[17.5rem_minmax(0,1fr)]");
    expect(html).not.toContain("15rem_minmax");
  });

  it("expone el filtro por rol con los 6 roles reales y Todos por defecto", () => {
    const bloques = [...html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)].filter((bloque) =>
      (bloque[1] ?? "").includes("data-filtro-rol-manual"),
    );
    expect(bloques).toHaveLength(2);
    for (const bloque of bloques) {
      const opciones = [...(bloque[2] ?? "").matchAll(/<option\b([^>]*)>([^<]*)<\/option>/g)];
      expect(opciones.map((opcion) => (opcion[2] ?? "").trim())).toEqual([
        "Todos los roles",
        ...Object.values(ETIQUETA_ROL_MANUAL),
      ]);
      expect(opciones.map((opcion) => (opcion[1] ?? "").match(/value="([^"]*)"/)?.[1] ?? "")).toEqual([
        "",
        ...Object.keys(ETIQUETA_ROL_MANUAL),
      ]);
      expect(opciones[0]?.[1] ?? "").toContain("selected");
    }
    expect(html).toContain("Ver secciones de");
  });

  it("asocia la etiqueta al control y mantiene todo visible sin JavaScript", () => {
    expect(html).toMatch(/<label[^>]*for="filtro-rol-manual"[^>]*>Ver secciones de<\/label>/);
    for (const coincidencia of html.matchAll(/<section\b([^>]*)>/g)) {
      if (!(coincidencia[1] ?? "").includes("data-seccion-manual")) continue;
      expect(coincidencia[1] ?? "").not.toContain("hidden");
    }
    expect(html).toContain(`${BLOQUES_MANUAL.length} secciones en total.`);
  });

  it("el contador anuncia con role=status y aria-live", () => {
    expect(html).toMatch(/<p id="resultado-busqueda-manual"[^>]*role="status"[^>]*>/);
    expect(html).toMatch(/<p id="resultado-busqueda-manual"[^>]*aria-live="polite"[^>]*>/);
  });

  it("declara los roles y los títulos destacables en el HTML", () => {
    expect(html.match(/data-roles-manual="[^"]*"/g)).toHaveLength(BLOQUES_MANUAL.length);
    for (const seccion of SECCIONES_MANUAL) {
      expect(html).toContain(`data-roles-manual="${seccion.roles.join(" ")}"`);
    }
    // Un h2 por sección más un enlace por sección en cada copia del índice (móvil y escritorio).
    expect(html.match(/data-titulo-manual="[^"]+"/g)).toHaveLength(BLOQUES_MANUAL.length * 3);
    expect(html.match(/<select\b[^>]*data-filtro-rol-manual/g)).toHaveLength(2);
  });

  it("carga los filtros desde un script empaquetado que importa el módulo puro", () => {
    expect(html).toMatch(/<script type="module" src="[^"]*manual\.astro\?astro&type=script[^"]*">/);
    expect(fuente).not.toContain("is:inline");
    expect(fuente).toContain('from "@/manual/busqueda"');
    for (const nombre of ["normalizarBusqueda", "rangosEnTexto", "seccionVisible", "textoAvisoConteo"]) {
      expect(fuente).toContain(nombre);
    }
  });

  it("el resaltado solo puede crear mark con nodos de texto", () => {
    const modulo = readFileSync(new URL("../manual/busqueda.ts", import.meta.url), "utf8");
    expect(fuente).toMatch(/createElement\(["']mark["']\)/);
    expect(modulo).not.toContain("document.");
    for (const revisada of [fuente, modulo]) {
      for (const prohibido of ["innerHTML", "insertAdjacentHTML", "outerHTML", "document.write"]) {
        expect(revisada).not.toContain(prohibido);
      }
    }
  });
});
