import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import { hrefPaso, PRIMEROS_PASOS } from "@/lib/vistas/primeros-pasos";
import { SECCIONES_MANUAL } from "@/manual/contenido";
import Pagina404 from "./404.astro";
import Pagina500 from "./500.astro";
import PaginaRecuperarClave from "./recuperar-clave.astro";

function rutasDefinidasEnPages(): Set<string> {
  const raiz = fileURLToPath(new URL(".", import.meta.url));
  const rutas = new Set<string>(["/"]);
  for (const archivo of readdirSync(raiz, { recursive: true, encoding: "utf8" })) {
    const limpio = archivo.replaceAll("\\", "/");
    if (!limpio.endsWith(".astro")) continue;
    if (limpio.split("/").some((seg) => seg.startsWith("_"))) continue;
    const sinExt = limpio.replace(/\.astro$/, "");
    const ruta = sinExt.endsWith("/index") ? `/${sinExt.slice(0, -"/index".length)}` : `/${sinExt}`;
    rutas.add(ruta === "/index" ? "/" : ruta);
  }
  return rutas;
}

describe("integridad de enlaces internos y anclas del manual", () => {
  it("resuelve cada ancla /manual#<id> de primeros pasos hacia una sección real y visible para ese rol", () => {
    const porId = new Map(SECCIONES_MANUAL.map((seccion) => [seccion.id, seccion]));
    for (const rol of USER_ROLES) {
      for (const paso of PRIMEROS_PASOS[rol]) {
        const href = hrefPaso(paso);
        expect(href).toMatch(/^\/manual#[a-z0-9-]+$/);
        const seccion = porId.get(paso.seccionManual);
        expect(seccion, `falta la sección #${paso.seccionManual} para ${rol}`).toBeDefined();
        expect(seccion!.roles, `la sección #${paso.seccionManual} debe incluir el rol ${rol}`).toContain(rol);
      }
    }
  });

  it("verifica que los enlaces internos de las páginas públicas y de error apunten a rutas válidas", async () => {
    const rutasValidas = rutasDefinidasEnPages();
    const contenedor = await AstroContainer.create();

    for (const componente of [Pagina404, Pagina500, PaginaRecuperarClave]) {
      const html = await contenedor.renderToString(componente, {
        locals: { user: null, idPeticion: "abc123def456" } as unknown as App.Locals,
        request: new Request("http://localhost:4321/"),
      });
      const hrefs = [...html.matchAll(/<a\b[^>]*\bhref="(\/[^"#?]*)/g)].map((m) => m[1]!).filter(Boolean);
      expect(hrefs.length).toBeGreaterThan(0);
      for (const href of hrefs) {
        expect(rutasValidas.has(href), `enlace interno roto: ${href}`).toBe(true);
      }
    }
  });
});
