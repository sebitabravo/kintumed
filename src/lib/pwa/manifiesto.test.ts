import { existsSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  crearManifiestoPwa,
  esActivoShellCacheable,
  esRutaDocumentoPwaCacheable,
  esRutaInvalidaCachePaginasPwa,
  extraerGeometriaSvgMaestro,
  extraerTokensDisenoPwa,
  generarIconoPngPwa,
  generarSvgIconoMaestro,
  inspeccionarCabeceraPng,
  normalizarRutaCachePwa,
} from "./manifiesto";

const contenidoDesignMd = readFileSync(new URL("../../../DESIGN.md", import.meta.url), "utf8");
const raizPublic = new URL("../../../public/", import.meta.url);

function leerPixelPng(buffer: Buffer, x: number, y: number): [number, number, number, number] {
  const { ancho } = inspeccionarCabeceraPng(buffer);
  const largoIdat = buffer.readUInt32BE(33);
  const crudo = inflateSync(buffer.subarray(41, 41 + largoIdat));
  const offset = y * (1 + ancho * 4) + 1 + x * 4;
  return [
    crudo[offset] ?? 0,
    crudo[offset + 1] ?? 0,
    crudo[offset + 2] ?? 0,
    crudo[offset + 3] ?? 0,
  ];
}

describe("dominio PWA (KIN-016)", () => {
  it("extrae los colores de marca y lienzo desde DESIGN.md", () => {
    const tokens = extraerTokensDisenoPwa(contenidoDesignMd);

    expect(tokens.brand).toMatch(/^#[0-9a-f]{6}$/i);
    expect(tokens.canvas).toMatch(/^#[0-9a-f]{6}$/i);
    expect(tokens.brandRgb).toEqual([15, 105, 180]);
    expect(tokens.canvasRgb).toEqual([255, 255, 255]);
  });

  it("falla si DESIGN.md no contiene los tokens requeridos o tiene formato inválido", () => {
    expect(() => extraerTokensDisenoPwa('---\ncolors:\n  ink: "negro"\n---')).toThrow(
      /Falta el token de color/,
    );
    expect(() =>
      extraerTokensDisenoPwa('---\ncolors:\n  brand: "invalido"\n  canvas: "invalido"\n---'),
    ).toThrow(/Token de color inválido/);
  });

  it("construye el manifiesto con 4 íconos PNG separados por purpose any y maskable y sin data-URL", () => {
    const tokens = extraerTokensDisenoPwa(contenidoDesignMd);
    const manifiesto = crearManifiestoPwa(tokens);

    expect(manifiesto.id).toBe("/pwa");
    expect(manifiesto.name).toBe("Kintumed — Traslados de pacientes");
    expect(manifiesto.short_name).toBe("Kintumed");
    expect(manifiesto.start_url).toBe("/pwa");
    expect(manifiesto.scope).toBe("/");
    expect(manifiesto.display).toBe("standalone");
    expect(manifiesto.theme_color).toBe(tokens.brand);
    expect(manifiesto.background_color).toBe(tokens.canvas);
    expect(manifiesto.icons).toEqual([
      { src: "/icons/pwa-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/pwa-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/pwa-maskable-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/pwa-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ]);
    for (const icono of manifiesto.icons) {
      expect(icono.src.startsWith("data:")).toBe(false);
    }
  });

  it("normaliza /pwa/atencion/<id> y /pwa/atenciones/<id> a la misma clave canónica de caché", () => {
    const id = "f47ac10b-58cc-4372-a567-0e02b2c3d479";

    expect(normalizarRutaCachePwa(`/pwa/atencion/${id}`)).toBe(`/pwa/atenciones/${id}`);
    expect(normalizarRutaCachePwa(`/pwa/atencion/${id}/`)).toBe(`/pwa/atenciones/${id}`);
    expect(normalizarRutaCachePwa(`/pwa/atenciones/${id}`)).toBe(`/pwa/atenciones/${id}`);
    expect(normalizarRutaCachePwa(`/pwa/atenciones/${id}/`)).toBe(`/pwa/atenciones/${id}`);
    expect(normalizarRutaCachePwa("/pwa/atenciones/")).toBe("/pwa/atenciones");
    expect(normalizarRutaCachePwa("/pwa/")).toBe("/pwa");
    expect(normalizarRutaCachePwa("/")).toBe("/");
  });

  it("delimita qué documentos y activos entran al caché e identifica rutas que invalidan páginas cacheadas", () => {
    expect(esRutaDocumentoPwaCacheable("/pwa")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/pwa/")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/pwa/atenciones")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/pwa/atenciones/abc")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/pwa/atencion/abc")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/api/atenciones/abc/hitos")).toBe(false);
    expect(esRutaDocumentoPwaCacheable("/consola/solicitudes")).toBe(false);
    expect(esRutaDocumentoPwaCacheable("/admin")).toBe(false);
    expect(esRutaDocumentoPwaCacheable("/login")).toBe(false);

    expect(esRutaInvalidaCachePaginasPwa("/login")).toBe(true);
    expect(esRutaInvalidaCachePaginasPwa("/logout")).toBe(true);
    expect(esRutaInvalidaCachePaginasPwa("/api/auth/logout")).toBe(true);
    expect(esRutaInvalidaCachePaginasPwa("/pwa/atenciones")).toBe(false);

    expect(esActivoShellCacheable("/_astro/chunk.js", "script")).toBe(true);
    expect(esActivoShellCacheable("/icons/pwa-192x192.png", "image")).toBe(true);
    expect(esActivoShellCacheable("/manifest.webmanifest", "manifest")).toBe(true);
    expect(esActivoShellCacheable("/_astro/chunk.js", "empty")).toBe(true);
    expect(esActivoShellCacheable("/api/bandeja", "empty")).toBe(false);
    expect(esActivoShellCacheable("/api/auth/token", "script")).toBe(false);
    expect(esActivoShellCacheable("/consola/solicitudes", "document")).toBe(false);
  });

  it("extrae la geometría del SVG maestro y rasteriza los PNG con esas mismas coordenadas", () => {
    const tokens = extraerTokensDisenoPwa(contenidoDesignMd);
    const svg = generarSvgIconoMaestro(tokens);
    expect(svg).toContain("<svg");
    expect(svg).toContain("rgb(15, 105, 180)");
    expect(svg).toContain("rgb(255, 255, 255)");
    expect(svg).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

    const geometria = extraerGeometriaSvgMaestro(svg);
    expect(geometria.viewBox).toBe(512);
    expect(geometria.rx).toBe(96);
    expect(geometria.circulos).toEqual([
      { cx: 116, cy: 324, r: 30 },
      { cx: 412, cy: 188, r: 36 },
    ]);
    expect(geometria.segmentos.length).toBe(5);

    const png512Any = generarIconoPngPwa({
      tamano: 512,
      maskable: false,
      brandRgb: tokens.brandRgb,
      canvasRgb: tokens.canvasRgb,
    });
    const png512Maskable = generarIconoPngPwa({
      tamano: 512,
      maskable: true,
      brandRgb: tokens.brandRgb,
      canvasRgb: tokens.canvasRgb,
    });

    // En 512x512 (any), los píxeles coinciden exactamente con las coordenadas del SVG maestro:
    expect(leerPixelPng(png512Any, 116, 324)).toEqual([255, 255, 255, 255]); // círculo origen
    expect(leerPixelPng(png512Any, 412, 188)).toEqual([255, 255, 255, 255]); // círculo destino
    expect(leerPixelPng(png512Any, 152, 324)).toEqual([255, 255, 255, 255]); // tramo horizontal origen
    expect(leerPixelPng(png512Any, 237, 256)).toEqual([255, 255, 255, 255]); // tramo diagonal
    expect(leerPixelPng(png512Any, 364, 170)).toEqual([255, 255, 255, 255]); // flecha superior
    expect(leerPixelPng(png512Any, 256, 420)).toEqual([15, 105, 180, 255]); // fondo brand
    expect(leerPixelPng(png512Any, 4, 4)).toEqual([0, 0, 0, 0]); // esquina exterior a rx=96 transparente
    expect(leerPixelPng(png512Maskable, 4, 4)).toEqual([15, 105, 180, 255]); // maskable cubre esquina

    expect(() => inspeccionarCabeceraPng(Buffer.from("no-es-png"))).toThrow(/Firma PNG inválida/);
    const sinIhdr = Buffer.from(png512Any);
    sinIhdr.write("XXXX", 12, "ascii");
    expect(() => inspeccionarCabeceraPng(sinIhdr)).toThrow(/Falta el chunk IHDR/);
  });

  it("mantiene public/manifest.webmanifest y los 4 íconos PNG en public/icons/ sincronizados", () => {
    const tokens = extraerTokensDisenoPwa(contenidoDesignMd);
    const esperado = crearManifiestoPwa(tokens);
    const rutaManifiesto = new URL("manifest.webmanifest", raizPublic);
    const rutaSvg = new URL("icons/icono-maestro.svg", raizPublic);

    expect(existsSync(rutaManifiesto)).toBe(true);
    expect(existsSync(rutaSvg)).toBe(true);
    expect(JSON.parse(readFileSync(rutaManifiesto, "utf8"))).toEqual(esperado);
    expect(readFileSync(rutaSvg, "utf8").replaceAll("\r\n", "\n")).toBe(
      generarSvgIconoMaestro(tokens),
    );

    for (const icono of esperado.icons) {
      const rutaRelativa = icono.src.replace(/^\//, "");
      const rutaArchivo = new URL(rutaRelativa, raizPublic);
      expect(existsSync(rutaArchivo), `Falta ${icono.src}`).toBe(true);
      const dimension = icono.sizes === "192x192" ? 192 : 512;
      const maskable = icono.purpose === "maskable";
      const pngDisco = readFileSync(rutaArchivo);
      const cabecera = inspeccionarCabeceraPng(pngDisco);
      expect(cabecera).toEqual({
        ancho: dimension,
        alto: dimension,
        colorType: 6,
        bitDepth: 8,
      });
      const pngEsperado = generarIconoPngPwa({
        tamano: dimension,
        maskable,
        brandRgb: tokens.brandRgb,
        canvasRgb: tokens.canvasRgb,
      });
      expect(pngDisco.equals(pngEsperado), `${icono.src} difiere del SVG rasterizado`).toBe(true);
    }
  });
});
