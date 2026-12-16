import { existsSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  crearManifiestoPwa,
  extraerGeometriaSvgMaestro,
  extraerTokensDisenoPwa,
  generarFaviconIco,
  generarIconoPngPwa,
  generarSvgIconoMaestro,
  inspeccionarCabeceraPng,
} from "./generar-iconos.mjs";

const contenidoDesignMd = readFileSync(new URL("../../DESIGN.md", import.meta.url), "utf8");
const raizPublic = new URL("../../public/", import.meta.url);

function decodificarPixelesPng(buffer: Buffer): Buffer {
  const header = inspeccionarCabeceraPng(buffer);
  const idatChunks: Buffer[] = [];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    if (type === "IDAT") idatChunks.push(buffer.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
    if (type === "IEND") break;
  }

  const rgba = inflateSync(Buffer.concat(idatChunks));
  const rowBytes = header.ancho * 4;
  const pixels = Buffer.alloc(rowBytes * header.alto);
  for (let y = 0; y < header.alto; y++) {
    const rowOffset = y * (rowBytes + 1);
    if (rgba[rowOffset] !== 0) throw new Error("Unexpected PNG filter in generated fixture");
    rgba.copy(pixels, y * rowBytes, rowOffset + 1, rowOffset + rowBytes + 1);
  }
  return pixels;
}

function readPixel(pixels: Buffer, width: number, x: number, y: number): number[] {
  const offset = (y * width + x) * 4;
  return [...pixels.subarray(offset, offset + 4)];
}

describe("generador PWA (KIN-016)", () => {
  it("construye el manifiesto con start_url cacheable y los íconos separados por propósito", () => {
    const manifiesto = crearManifiestoPwa(extraerTokensDisenoPwa(contenidoDesignMd));

    expect(manifiesto.start_url).toBe("/pwa/atenciones");
    expect(manifiesto.scope).toBe("/");
    expect(manifiesto.display).toBe("standalone");
    expect(manifiesto.shortcuts.map(({ url }) => url)).toEqual(["/pwa/atenciones", "/manual"]);
    expect(manifiesto.icons.map(({ sizes, purpose }) => [sizes, purpose])).toEqual([
      ["192x192", "any"],
      ["512x512", "any"],
      ["192x192", "maskable"],
      ["512x512", "maskable"],
    ]);
  });

  it("rasteriza píxeles según la geometría del SVG maestro", () => {
    const tokens = extraerTokensDisenoPwa(contenidoDesignMd);
    const geometry = extraerGeometriaSvgMaestro(generarSvgIconoMaestro(tokens));
    const png = generarIconoPngPwa({
      tamano: 512,
      maskable: false,
      brandRgb: tokens.brandRgb,
      canvasRgb: tokens.canvasRgb,
    });
    const pixels = decodificarPixelesPng(png);

    expect(geometry.segments).toHaveLength(5);
    expect(readPixel(pixels, 512, 116, 324)).toEqual([...tokens.canvasRgb, 255]);
    expect(readPixel(pixels, 512, 256, 420)).toEqual([...tokens.brandRgb, 255]);
    expect(readPixel(pixels, 512, 4, 4)).toEqual([0, 0, 0, 0]);
  });

  it("mantiene manifiesto y SVG sincronizados en public/", () => {
    const tokens = extraerTokensDisenoPwa(contenidoDesignMd);
    const manifiesto = crearManifiestoPwa(tokens);
    const rutaManifiesto = new URL("manifest.webmanifest", raizPublic);
    const rutaSvg = new URL("icons/icono-maestro.svg", raizPublic);

    expect(existsSync(rutaManifiesto)).toBe(true);
    expect(JSON.parse(readFileSync(rutaManifiesto, "utf8"))).toEqual(manifiesto);
    expect(readFileSync(rutaSvg, "utf8").replaceAll("\r\n", "\n")).toBe(
      generarSvgIconoMaestro(tokens),
    );
  });

  it.each([
    ["any 192", "/icons/pwa-192x192.png", 192, false],
    ["any 512", "/icons/pwa-512x512.png", 512, false],
    ["maskable 192", "/icons/pwa-maskable-192x192.png", 192, true],
    ["maskable 512", "/icons/pwa-maskable-512x512.png", 512, true],
  ] as const)("mantiene los píxeles PNG de %s sincronizados", (_title, src, dimension, maskable) => {
    const tokens = extraerTokensDisenoPwa(contenidoDesignMd);
    const archivo = readFileSync(new URL(src.slice(1), raizPublic));
    const generado = generarIconoPngPwa({
        tamano: dimension,
        maskable,
        brandRgb: tokens.brandRgb,
        canvasRgb: tokens.canvasRgb,
      });

    expect(inspeccionarCabeceraPng(archivo)).toEqual({
      ancho: dimension,
      alto: dimension,
      colorType: 6,
      bitDepth: 8,
    });
    expect(decodificarPixelesPng(archivo)).toEqual(decodificarPixelesPng(generado));
  });

  it("mantiene public/favicon.ico sincronizado como contenedor ICO válido con PNG 32x32", () => {
    const tokens = extraerTokensDisenoPwa(contenidoDesignMd);
    const rutaIco = new URL("favicon.ico", raizPublic);
    expect(existsSync(rutaIco)).toBe(true);
    const archivo = readFileSync(rutaIco);
    const esperado = generarFaviconIco(
      generarIconoPngPwa({
        tamano: 32,
        maskable: false,
        brandRgb: tokens.brandRgb,
        canvasRgb: tokens.canvasRgb,
      }),
    );
    expect(archivo.equals(esperado)).toBe(true);
    expect(archivo.readUInt16LE(0)).toBe(0);
    expect(archivo.readUInt16LE(2)).toBe(1);
    expect(archivo.readUInt16LE(4)).toBe(1);
    expect(archivo[6]).toBe(32);
    expect(archivo[7]).toBe(32);
  });
});
