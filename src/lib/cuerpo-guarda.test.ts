import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ_API = path.resolve(process.cwd(), "src/pages/api");

// sync.ts tiene su propio lector por bloques con tope de 128 KiB; no usa request.json() y no entra aquí.
const EXENTOS = new Set([path.join(RAIZ_API, "sync.ts")]);

const LECTURA_DIRECTA = /\brequest\.(json|formData|text|arrayBuffer|blob)\s*\(/;

function archivosDeEndpoints(directorio: string): string[] {
  return readdirSync(directorio).flatMap((entrada) => {
    const ruta = path.join(directorio, entrada);
    if (statSync(ruta).isDirectory()) return archivosDeEndpoints(ruta);
    const esFuente = /\.(ts|astro)$/.test(entrada) && !/\.test\.ts$/.test(entrada);
    return esFuente && !EXENTOS.has(ruta) ? [ruta] : [];
  });
}

describe("lectura acotada del cuerpo en endpoints", () => {
  it("ningún endpoint llama request.json/formData/text directo; usa src/lib/cuerpo.ts", () => {
    const infractores = archivosDeEndpoints(RAIZ_API)
      .filter((ruta) => LECTURA_DIRECTA.test(readFileSync(ruta, "utf8")))
      .map((ruta) => path.relative(process.cwd(), ruta));

    expect(infractores).toEqual([]);
  });

  it("el patrón atrapa las lecturas directas, incluida la forma context.request", () => {
    expect(LECTURA_DIRECTA.test("entrada = await request.json();")).toBe(true);
    expect(LECTURA_DIRECTA.test("const f = await context.request.formData();")).toBe(true);
    expect(LECTURA_DIRECTA.test("const t = await request.text();")).toBe(true);
    expect(LECTURA_DIRECTA.test("entrada = await leerJsonAcotado(request);")).toBe(false);
  });
});
