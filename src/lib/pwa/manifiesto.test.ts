import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  crearManifiestoPwa,
  esActivoShellCacheable,
  esRutaDocumentoPwaCacheable,
  extraerTokensDisenoPwa,
  generarIconoPngPwa,
  generarSvgIconoMaestro,
  inspeccionarCabeceraPng,
  normalizarRutaCachePwa,
} from "./manifiesto";

const contenidoDesignMd = readFileSync(new URL("../../../DESIGN.md", import.meta.url), "utf8");
const raizPublic = new URL("../../../public/", import.meta.url);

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

  it("delimita qué documentos y activos entran al caché sin incluir /api/* ni vistas de consola", () => {
    expect(esRutaDocumentoPwaCacheable("/pwa")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/pwa/")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/pwa/atenciones")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/pwa/atenciones/abc")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/pwa/atencion/abc")).toBe(true);
    expect(esRutaDocumentoPwaCacheable("/api/atenciones/abc/hitos")).toBe(false);
    expect(esRutaDocumentoPwaCacheable("/consola/solicitudes")).toBe(false);
    expect(esRutaDocumentoPwaCacheable("/admin")).toBe(false);
    expect(esRutaDocumentoPwaCacheable("/login")).toBe(false);

    expect(esActivoShellCacheable("/_astro/chunk.js", "script")).toBe(true);
    expect(esActivoShellCacheable("/icons/pwa-192x192.png", "image")).toBe(true);
    expect(esActivoShellCacheable("/manifest.webmanifest", "manifest")).toBe(true);
    expect(esActivoShellCacheable("/_astro/chunk.js", "empty")).toBe(true);
    expect(esActivoShellCacheable("/api/bandeja", "empty")).toBe(false);
    expect(esActivoShellCacheable("/api/auth/token", "script")).toBe(false);
    expect(esActivoShellCacheable("/consola/solicitudes", "document")).toBe(false);
  });

  it("genera PNGs reales de 192 y 512 px y SVG maestro sin literales hexadecimales", () => {
    const tokens = extraerTokensDisenoPwa(contenidoDesignMd);
    const svg = generarSvgIconoMaestro(tokens);
    expect(svg).toContain("<svg");
    expect(svg).toContain("rgb(15, 105, 180)");
    expect(svg).toContain("rgb(255, 255, 255)");
    expect(svg).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

    const png192 = generarIconoPngPwa({
      tamano: 192,
      maskable: false,
      brandRgb: tokens.brandRgb,
      canvasRgb: tokens.canvasRgb,
    });
    const png512 = generarIconoPngPwa({
      tamano: 512,
      maskable: true,
      brandRgb: tokens.brandRgb,
      canvasRgb: tokens.canvasRgb,
    });

    expect(inspeccionarCabeceraPng(png192)).toEqual({
      ancho: 192,
      alto: 192,
      colorType: 6,
      bitDepth: 8,
    });
    expect(inspeccionarCabeceraPng(png512)).toEqual({
      ancho: 512,
      alto: 512,
      colorType: 6,
      bitDepth: 8,
    });
    expect(() => inspeccionarCabeceraPng(Buffer.from("no-es-png"))).toThrow(/Firma PNG inválida/);
    const sinIhdr = Buffer.from(png192);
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
      const cabecera = inspeccionarCabeceraPng(readFileSync(rutaArchivo));
      expect(cabecera).toEqual({
        ancho: dimension,
        alto: dimension,
        colorType: 6,
        bitDepth: 8,
      });
    }
  });
});
