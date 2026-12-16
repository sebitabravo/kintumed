import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TITULO_PANTALLA, tituloPantalla } from "./pantalla-siguiente";

const fuenteDe = (ruta: string): string => {
  const archivos = [`../../pages${ruta}.astro`, `../../pages${ruta}/index.astro`].map((r) => new URL(r, import.meta.url));
  const archivo = archivos.find((candidato) => existsSync(candidato));
  if (!archivo) throw new Error(`Sin página para ${ruta}`);
  return readFileSync(archivo, "utf8");
};

describe("tituloPantalla", () => {
  it.each(Object.entries(TITULO_PANTALLA))("%s anuncia el mismo título que su página", (ruta, titulo) => {
    expect(fuenteDe(ruta)).toContain(`titulo="${titulo}"`);
  });

  it("reconoce las pantallas de detalle", () => {
    expect(tituloPantalla("/consola/solicitudes/abc")).toBe("Detalle de solicitud");
    expect(tituloPantalla("/consola/cama/abc")).toBe("Detalle de gestión de cama");
    expect(tituloPantalla("/consola/historial/abc")).toBe("Historial de la solicitud");
  });

  it("usa el número de la FAT tocada y no inventa uno si falta", () => {
    expect(tituloPantalla("/pwa/atenciones/abc", " N.º 7079 ")).toBe("FAT N.º 7079");
    expect(tituloPantalla("/pwa/atenciones/abc")).toBeNull();
  });

  it("ignora la barra final y no reconoce rutas ajenas", () => {
    expect(tituloPantalla("/cuenta/")).toBe("Mi cuenta");
    expect(tituloPantalla("/toString")).toBeNull();
    expect(tituloPantalla("/")).toBeNull();
  });
});
