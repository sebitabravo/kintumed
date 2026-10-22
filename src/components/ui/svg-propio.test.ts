import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import Marca from "./Marca.astro";
import Vacio from "./Vacio.astro";
import LoginPage from "@/pages/login.astro";

// En Windows, `URL.pathname` deja `/D:/...`; fileURLToPath devuelve la ruta nativa.
const directorioComponentes = fileURLToPath(new URL(".", import.meta.url));
const directorioLayouts = fileURLToPath(new URL("../../layouts/", import.meta.url));

const leerAstros = (directorio: string): string[] =>
  readdirSync(directorio, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(directorio, entrada.name);
    if (entrada.isDirectory()) return leerAstros(ruta);
    return entrada.name.endsWith(".astro") ? [readFileSync(ruta, "utf8")] : [];
  });

describe("símbolo SVG propio", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("usa el mismo símbolo de ruta en la marca con color actual y semántica decorativa", async () => {
    const html = await container.renderToString(Marca);

    expect(html).toContain("<svg");
    expect(html).toContain("data-simbolo-ruta");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('stroke="currentColor"');
    expect(html).not.toContain('fill="#');
    expect(html).not.toContain('stroke="#');
  });

  it("puede incorporar ilustración decorativa en el estado vacío sin reemplazar el texto", async () => {
    const html = await container.renderToString(Vacio, {
      props: { titulo: "Sin solicitudes", ilustracion: true },
      slots: { default: "Las solicitudes aparecerán aquí." },
    });

    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("Las solicitudes aparecerán aquí.");
    expect(html).toContain("Sin solicitudes");
  });

  it("incluye la ilustración abstracta en el panel de marca del login", async () => {
    const html = await container.renderToString(LoginPage);

    expect(html).toContain("data-entrar");
    expect(html).toContain('data-simbolo-ruta="login"');
    expect(html).toContain("bg-navy");
    expect(html).toContain('aria-hidden="true"');
  });

  it("impide colores SVG codificados y estilos de color inline en componentes y layouts Astro", () => {
    const fuentes = [...leerAstros(directorioComponentes), ...leerAstros(directorioLayouts)];

    expect(fuentes.some((fuente) => /fill\s*=\s*["']#/i.test(fuente))).toBe(false);
    expect(fuentes.some((fuente) => /stroke\s*=\s*["']#/i.test(fuente))).toBe(false);
    expect(fuentes.some((fuente) => /style\s*=\s*["'][^"']*\b(?:color|fill|stroke)\s*:/i.test(fuente))).toBe(false);
  });
});
