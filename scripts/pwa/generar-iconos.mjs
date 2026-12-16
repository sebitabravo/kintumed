import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const SIGNATURE_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const DESIGN_PATH = new URL("../../DESIGN.md", import.meta.url);
const PUBLIC_PATH = new URL("../../public/", import.meta.url);

function hexToRgb(hex) {
  const value = hex.trim().slice(1);
  if (!/^[0-9a-fA-F]{6}$/.test(value)) {
    throw new Error(`Invalid color token: ${hex}`);
  }
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function extractColor(designContent, key) {
  const match = designContent.match(new RegExp(`^\\s*${key}:\\s*"([^"]+)"`, "m"));
  const value = match?.[1]?.trim();
  if (!value) throw new Error(`Missing color token "${key}" in DESIGN.md`);
  return value;
}

export function extraerTokensDisenoPwa(designContent) {
  const brand = extractColor(designContent, "brand");
  const canvas = extractColor(designContent, "canvas");
  return { brand, canvas, brandRgb: hexToRgb(brand), canvasRgb: hexToRgb(canvas) };
}

export function crearManifiestoPwa(tokens) {
  return {
    id: "/pwa",
    name: "Kintumed — Traslados de pacientes",
    short_name: "Kintumed",
    description:
      "Coordinación y trazabilidad de solicitudes de traslado de pacientes (piloto sintético).",
    lang: "es-CL",
    dir: "ltr",
    start_url: "/pwa/atenciones",
    scope: "/",
    display: "standalone",
    background_color: tokens.canvas,
    theme_color: tokens.brand,
    icons: [
      {
        src: "/icons/pwa-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/pwa-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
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
    ],
    categories: ["medical", "productivity"],
    shortcuts: [
      { name: "Atenciones asignadas", short_name: "Atenciones", url: "/pwa/atenciones" },
      { name: "Manual de usuario", short_name: "Ayuda", url: "/manual" },
    ].map((acceso) => ({
      ...acceso,
      icons: [{ src: "/icons/pwa-192x192.png", sizes: "192x192", type: "image/png" }],
    })),
  };
}

export function generarSvgIconoMaestro(tokens) {
  const [brandRed, brandGreen, brandBlue] = tokens.brandRgb;
  const [canvasRed, canvasGreen, canvasBlue] = tokens.canvasRgb;
  const brandColor = `rgb(${brandRed}, ${brandGreen}, ${brandBlue})`;
  const canvasColor = `rgb(${canvasRed}, ${canvasGreen}, ${canvasBlue})`;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">',
    `  <rect width="512" height="512" rx="96" fill="${brandColor}" />`,
    "  <path",
    '    d="M116 324L188 324L286 188L372 188"',
    `    stroke="${canvasColor}"`,
    '    stroke-width="24"',
    '    stroke-linecap="round"',
    '    stroke-linejoin="round"',
    "  />",
    "  <path",
    '    d="M344 152L384 188L344 224"',
    `    stroke="${canvasColor}"`,
    '    stroke-width="24"',
    '    stroke-linecap="round"',
    '    stroke-linejoin="round"',
    "  />",
    `  <circle cx="116" cy="324" r="30" fill="${canvasColor}" />`,
    `  <circle cx="412" cy="188" r="36" fill="${canvasColor}" />`,
    "</svg>",
    "",
  ].join("\n");
}

export function extraerGeometriaSvgMaestro(svg) {
  const viewBoxMatch = svg.match(/viewBox="0 0 (\d+) \1"/);
  const rxMatch = svg.match(/<rect[^>]*\srx="(\d+)"/);
  const viewBox = Number(viewBoxMatch?.[1] ?? 512);
  const rx = Number(rxMatch?.[1] ?? 96);
  const segments = [];

  for (const pathMatch of svg.matchAll(/<path[\s\S]*?\/>/g)) {
    const block = pathMatch[0];
    const path = block.match(/\sd="([^"]+)"/)?.[1] ?? "";
    const strokeWidth = Number(block.match(/\sstroke-width="(\d+)"/)?.[1] ?? 24);
    const points = [...path.matchAll(/[ML](\d+)\s+(\d+)/g)].map((match) => ({
      x: Number(match[1]),
      y: Number(match[2]),
    }));
    for (let index = 0; index + 1 < points.length; index++) {
      const start = points[index];
      const end = points[index + 1];
      segments.push({
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        strokeRadius: strokeWidth / 2,
      });
    }
  }

  const circles = [...svg.matchAll(/<circle\s+cx="(\d+)"\s+cy="(\d+)"\s+r="(\d+)"/g)].map(
    (match) => ({ cx: Number(match[1]), cy: Number(match[2]), r: Number(match[3]) }),
  );
  return { viewBox, rx, segments, circles };
}

function prepararGeometriaSvg(geometry, maskable) {
  const scale = maskable ? 0.76 : 1;
  const midpoint = geometry.viewBox / 2;
  const transformar = (coordenada) => (coordenada - midpoint) * scale + midpoint;
  const circles = geometry.circles.map((circle) => ({
    cx: transformar(circle.cx),
    cy: transformar(circle.cy),
    r: circle.r * scale,
    radiusSquared: (circle.r * scale) ** 2,
  }));
  const segments = geometry.segments.map((segment) => ({
    x1: transformar(segment.x1),
    y1: transformar(segment.y1),
    x2: transformar(segment.x2),
    y2: transformar(segment.y2),
    strokeRadius: segment.strokeRadius * scale,
  }));
  for (const segment of segments) {
    segment.dx = segment.x2 - segment.x1;
    segment.dy = segment.y2 - segment.y1;
    segment.lengthSquared = segment.dx * segment.dx + segment.dy * segment.dy;
    segment.radiusSquared = segment.strokeRadius * segment.strokeRadius;
    segment.distanceLimitSquared = segment.radiusSquared * segment.lengthSquared;
    segment.minX = Math.min(segment.x1, segment.x2) - segment.strokeRadius;
    segment.maxX = Math.max(segment.x1, segment.x2) + segment.strokeRadius;
    segment.minY = Math.min(segment.y1, segment.y2) - segment.strokeRadius;
    segment.maxY = Math.max(segment.y1, segment.y2) + segment.strokeRadius;
  }
  return { ...geometry, circles, segments };
}

function limitesPixeles(minimo, maximo, factor, tamano) {
  return [
    Math.max(0, Math.ceil(minimo / factor - 0.5)),
    Math.min(tamano - 1, Math.floor(maximo / factor - 0.5)),
  ];
}

function colorearTrazo(rawPixels, offset, canvasRgb) {
  if (rawPixels[offset + 3] === 0) return;
  rawPixels[offset] = canvasRgb[0];
  rawPixels[offset + 1] = canvasRgb[1];
  rawPixels[offset + 2] = canvasRgb[2];
}

function rasterizarCirculo(rawPixels, bytesPerRow, factor, tamano, circle, canvasRgb) {
  const [minX, maxX] = limitesPixeles(circle.cx - circle.r, circle.cx + circle.r, factor, tamano);
  const [minY, maxY] = limitesPixeles(circle.cy - circle.r, circle.cy + circle.r, factor, tamano);
  for (let y = minY; y <= maxY; y++) {
    const py = (y + 0.5) * factor;
    const dy = py - circle.cy;
    const dySquared = dy * dy;
    for (let x = minX; x <= maxX; x++) {
      const px = (x + 0.5) * factor;
      const dx = px - circle.cx;
      if (dx * dx + dySquared > circle.radiusSquared) continue;
      colorearTrazo(rawPixels, y * bytesPerRow + 1 + x * 4, canvasRgb);
    }
  }
}

function rasterizarSegmento(rawPixels, bytesPerRow, factor, tamano, segment, canvasRgb) {
  const [minX, maxX] = limitesPixeles(segment.minX, segment.maxX, factor, tamano);
  const [minY, maxY] = limitesPixeles(segment.minY, segment.maxY, factor, tamano);
  for (let y = minY; y <= maxY; y++) {
    const py = (y + 0.5) * factor;
    for (let x = minX; x <= maxX; x++) {
      const offset = y * bytesPerRow + 1 + x * 4;
      if (rawPixels[offset + 3] === 0) continue;
      const px = (x + 0.5) * factor;
      const relativeX = px - segment.x1;
      const relativeY = py - segment.y1;
      const projection = relativeX * segment.dx + relativeY * segment.dy;
      const distanciaX =
        projection <= 0
          ? relativeX
          : projection >= segment.lengthSquared
            ? px - segment.x2
            : relativeX - (projection / segment.lengthSquared) * segment.dx;
      const distanciaY =
        projection <= 0
          ? relativeY
          : projection >= segment.lengthSquared
            ? py - segment.y2
            : relativeY - (projection / segment.lengthSquared) * segment.dy;
      if (distanciaX ** 2 + distanciaY ** 2 <= segment.radiusSquared) {
        colorearTrazo(rawPixels, offset, canvasRgb);
      }
    }
  }
}

function rasterizarGeometria(rawPixels, bytesPerRow, factor, tamano, geometry, canvasRgb) {
  for (const circle of geometry.circles) {
    rasterizarCirculo(rawPixels, bytesPerRow, factor, tamano, circle, canvasRgb);
  }
  for (const segment of geometry.segments) {
    rasterizarSegmento(rawPixels, bytesPerRow, factor, tamano, segment, canvasRgb);
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index++) {
    let value = index;
    for (let bit = 0; bit < 8; bit++) {
      value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(data) {
  let crc = 0xffffffff;
  for (let index = 0; index < data.length; index++) {
    crc = CRC_TABLE[(crc ^ (data[index] ?? 0)) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createPngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, "ascii");
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

export function generarIconoPngPwa(options) {
  const { tamano, maskable, brandRgb, canvasRgb } = options;
  const svg = generarSvgIconoMaestro({ brandRgb, canvasRgb });
  const geometry = prepararGeometriaSvg(extraerGeometriaSvgMaestro(svg), maskable);
  const [brandRed, brandGreen, brandBlue] = brandRgb;
  const bytesPerRow = 1 + tamano * 4;
  const rawPixels = Buffer.alloc(bytesPerRow * tamano);
  const viewFactor = geometry.viewBox / tamano;
  const colorMarca = Buffer.from([brandRed, brandGreen, brandBlue, 255]);
  const radioEsquina = geometry.rx;
  const centro = geometry.viewBox / 2;

  for (let y = 0; y < tamano; y++) {
    const rowStart = y * bytesPerRow;
    rawPixels[rowStart] = 0;
    let minX = 0;
    let maxX = tamano - 1;
    if (!maskable) {
      const py = (y + 0.5) * viewFactor;
      const dy = Math.max(Math.abs(py - centro) - (centro - radioEsquina), 0);
      const semiancho = centro - radioEsquina + Math.sqrt(radioEsquina ** 2 - dy ** 2);
      [minX, maxX] = limitesPixeles(centro - semiancho, centro + semiancho, viewFactor, tamano);
    }
    if (minX <= maxX) {
      rawPixels.fill(colorMarca, rowStart + 1 + minX * 4, rowStart + 1 + (maxX + 1) * 4);
    }
  }
  rasterizarGeometria(rawPixels, bytesPerRow, viewFactor, tamano, geometry, canvasRgb);

  const header = Buffer.alloc(13);
  header.writeUInt32BE(tamano, 0);
  header.writeUInt32BE(tamano, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    SIGNATURE_PNG,
    createPngChunk("IHDR", header),
    createPngChunk("IDAT", deflateSync(rawPixels)),
    createPngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export function inspeccionarCabeceraPng(buffer) {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(SIGNATURE_PNG)) {
    throw new Error("Invalid PNG signature");
  }
  if (buffer.subarray(12, 16).toString("ascii") !== "IHDR") {
    throw new Error("PNG is missing an IHDR chunk");
  }
  return {
    ancho: buffer.readUInt32BE(16),
    alto: buffer.readUInt32BE(20),
    bitDepth: buffer[24] ?? 0,
    colorType: buffer[25] ?? 0,
  };
}

export function generarFaviconIco(png32Buffer) {
  const { ancho, alto } = inspeccionarCabeceraPng(png32Buffer);
  if (ancho !== 32 || alto !== 32) {
    throw new Error(`El favicon ICO espera un PNG 32x32, recibido ${ancho}x${alto}`);
  }
  const encabezado = Buffer.alloc(6);
  encabezado.writeUInt16LE(0, 0);
  encabezado.writeUInt16LE(1, 2); // tipo 1 = icono (.ico)
  encabezado.writeUInt16LE(1, 4); // 1 imagen embebida

  const entrada = Buffer.alloc(16);
  entrada[0] = 32;
  entrada[1] = 32;
  entrada[2] = 0;
  entrada[3] = 0;
  entrada.writeUInt16LE(1, 4);
  entrada.writeUInt16LE(32, 6);
  entrada.writeUInt32LE(png32Buffer.length, 8);
  entrada.writeUInt32LE(encabezado.length + entrada.length, 12);

  return Buffer.concat([encabezado, entrada, png32Buffer]);
}

export function generarActivosPwa() {
  const tokens = extraerTokensDisenoPwa(readFileSync(DESIGN_PATH, "utf8"));
  const manifest = crearManifiestoPwa(tokens);
  const iconsPath = new URL("icons/", PUBLIC_PATH);
  mkdirSync(iconsPath, { recursive: true });
  writeFileSync(new URL("manifest.webmanifest", PUBLIC_PATH), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(new URL("icons/icono-maestro.svg", PUBLIC_PATH), generarSvgIconoMaestro(tokens));
  writeFileSync(
    new URL("favicon.ico", PUBLIC_PATH),
    generarFaviconIco(
      generarIconoPngPwa({
        tamano: 32,
        maskable: false,
        brandRgb: tokens.brandRgb,
        canvasRgb: tokens.canvasRgb,
      }),
    ),
  );

  for (const icon of manifest.icons) {
    const size = icon.sizes === "192x192" ? 192 : 512;
    const maskable = icon.purpose === "maskable";
    const iconPath = new URL(icon.src.slice("/icons/".length), iconsPath);
    writeFileSync(
      iconPath,
      generarIconoPngPwa({
        tamano: size,
        maskable,
        brandRgb: tokens.brandRgb,
        canvasRgb: tokens.canvasRgb,
      }),
    );
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath && existsSync(DESIGN_PATH)) generarActivosPwa();
