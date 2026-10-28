import { deflateSync } from "node:zlib";

export type TuplaRgb = readonly [number, number, number];

export interface TokensDisenoPwa {
  brand: string;
  canvas: string;
  brandRgb: TuplaRgb;
  canvasRgb: TuplaRgb;
}

export interface IconoManifiestoPwa {
  src: string;
  sizes: "192x192" | "512x512";
  type: "image/png";
  purpose: "any" | "maskable";
}

export interface ManifiestoPwa {
  id: string;
  name: string;
  short_name: string;
  description: string;
  lang: string;
  dir: "ltr";
  start_url: string;
  scope: string;
  display: "standalone";
  orientation: "portrait";
  background_color: string;
  theme_color: string;
  icons: IconoManifiestoPwa[];
}

export interface OpcionesIconoPngPwa {
  tamano: 192 | 512;
  maskable: boolean;
  brandRgb: TuplaRgb;
  canvasRgb: TuplaRgb;
}

export interface CabeceraPng {
  ancho: number;
  alto: number;
  bitDepth: number;
  colorType: number;
}

interface PuntoSegmento {
  px: number;
  py: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const FIRMA_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function hexARgb(hex: string): TuplaRgb {
  const limpio = hex.trim().slice(1);
  if (!/^[0-9a-fA-F]{6}$/.test(limpio)) {
    throw new Error(`Token de color inválido: ${hex}`);
  }
  return [
    Number.parseInt(limpio.slice(0, 2), 16),
    Number.parseInt(limpio.slice(2, 4), 16),
    Number.parseInt(limpio.slice(4, 6), 16),
  ];
}

function extraerColorYaml(contenidoDesignMd: string, clave: string): string {
  const patron = new RegExp(`^\\s*${clave}:\\s*"([^"]+)"`, "m");
  const coincidencia = contenidoDesignMd.match(patron);
  const valor = coincidencia?.[1]?.trim();
  if (!valor) {
    throw new Error(`Falta el token de color "${clave}" en DESIGN.md`);
  }
  return valor;
}

export function extraerTokensDisenoPwa(contenidoDesignMd: string): TokensDisenoPwa {
  const brand = extraerColorYaml(contenidoDesignMd, "brand");
  const canvas = extraerColorYaml(contenidoDesignMd, "canvas");
  return {
    brand,
    canvas,
    brandRgb: hexARgb(brand),
    canvasRgb: hexARgb(canvas),
  };
}

export function crearManifiestoPwa(tokens: TokensDisenoPwa): ManifiestoPwa {
  return {
    id: "/pwa",
    name: "Kintumed — Traslados de pacientes",
    short_name: "Kintumed",
    description:
      "Coordinación y trazabilidad de solicitudes de traslado de pacientes (piloto sintético).",
    lang: "es-CL",
    dir: "ltr",
    start_url: "/pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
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
  };
}

export function normalizarRutaCachePwa(pathname: string): string {
  const sinBarra =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const singular = sinBarra.match(/^\/pwa\/atencion\/([^/]+)$/);
  if (singular?.[1]) {
    return `/pwa/atenciones/${singular[1]}`;
  }
  return sinBarra;
}

export function esRutaDocumentoPwaCacheable(pathname: string): boolean {
  const normalizada = normalizarRutaCachePwa(pathname);
  if (normalizada.startsWith("/api/")) {
    return false;
  }
  return normalizada === "/pwa" || normalizada.startsWith("/pwa/");
}

export function esActivoShellCacheable(pathname: string, destination: string): boolean {
  if (pathname.startsWith("/api/")) {
    return false;
  }
  if (["script", "style", "worker", "font", "image", "manifest"].includes(destination)) {
    return true;
  }
  return (
    pathname === "/manifest.webmanifest" ||
    /^\/(?:_astro|icons|@vite|src|node_modules)\//.test(pathname)
  );
}

export function generarSvgIconoMaestro(tokens: TokensDisenoPwa): string {
  const [br, bg, bb] = tokens.brandRgb;
  const [cr, cg, cb] = tokens.canvasRgb;
  const colorMarca = `rgb(${br}, ${bg}, ${bb})`;
  const colorLienzo = `rgb(${cr}, ${cg}, ${cb})`;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">',
    `  <rect width="512" height="512" rx="96" fill="${colorMarca}" />`,
    "  <path",
    '    d="M116 324H188C242 324 230 188 286 188H372"',
    `    stroke="${colorLienzo}"`,
    '    stroke-width="24"',
    '    stroke-linecap="round"',
    "  />",
    "  <path",
    '    d="M344 152L384 188L344 224"',
    `    stroke="${colorLienzo}"`,
    '    stroke-width="24"',
    '    stroke-linecap="round"',
    '    stroke-linejoin="round"',
    "  />",
    `  <circle cx="116" cy="324" r="30" fill="${colorLienzo}" />`,
    `  <circle cx="412" cy="188" r="36" fill="${colorLienzo}" />`,
    "</svg>",
    "",
  ].join("\n");
}

function distanciaSegmento(segmento: PuntoSegmento): number {
  const { px, py, x1, y1, x2, y2 } = segmento;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const largoCuadrado = dx * dx + dy * dy;
  if (largoCuadrado === 0) {
    return Math.hypot(px - x1, py - y1);
  }
  const proyeccion = Math.max(
    0,
    Math.min(1, ((px - x1) * dx + (py - y1) * dy) / largoCuadrado),
  );
  return Math.hypot(px - (x1 + proyeccion * dx), py - (y1 + proyeccion * dy));
}

function dentroRectanguloRedondeado(u: number, v: number, radio: number): boolean {
  const dx = Math.max(Math.abs(u - 0.5) - (0.5 - radio), 0);
  const dy = Math.max(Math.abs(v - 0.5) - (0.5 - radio), 0);
  return Math.hypot(dx, dy) <= radio;
}

function dentroSimboloRuta(u: number, v: number, maskable: boolean): boolean {
  const escala = maskable ? 0.76 : 1;
  const x = (u - 0.5) / escala + 0.5;
  const y = (v - 0.5) / escala + 0.5;
  if (x < 0 || x > 1 || y < 0 || y > 1) {
    return false;
  }

  const grosor = 0.024;
  const origen = Math.hypot(x - 0.23, y - 0.63) <= 0.058;
  const destino = Math.hypot(x - 0.8, y - 0.37) <= 0.07;
  const tramoHorizontalOrigen =
    distanciaSegmento({ px: x, py: y, x1: 0.23, y1: 0.63, x2: 0.38, y2: 0.63 }) <= grosor;
  const tramoDiagonal =
    distanciaSegmento({ px: x, py: y, x1: 0.38, y1: 0.63, x2: 0.56, y2: 0.37 }) <= grosor;
  const tramoHorizontalDestino =
    distanciaSegmento({ px: x, py: y, x1: 0.56, y1: 0.37, x2: 0.72, y2: 0.37 }) <= grosor;
  const flechaSuperior =
    distanciaSegmento({ px: x, py: y, x1: 0.66, y1: 0.3, x2: 0.74, y2: 0.37 }) <= grosor;
  const flechaInferior =
    distanciaSegmento({ px: x, py: y, x1: 0.66, y1: 0.44, x2: 0.74, y2: 0.37 }) <= grosor;

  return (
    origen ||
    destino ||
    tramoHorizontalOrigen ||
    tramoDiagonal ||
    tramoHorizontalDestino ||
    flechaSuperior ||
    flechaInferior
  );
}

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let indice = 0; indice < 256; indice++) {
    let valor = indice;
    for (let bit = 0; bit < 8; bit++) {
      valor = (valor & 1) !== 0 ? 0xedb88320 ^ (valor >>> 1) : valor >>> 1;
    }
    tabla[indice] = valor >>> 0;
  }
  return tabla;
})();

function calcularCrc32(datos: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < datos.length; i++) {
    crc = TABLA_CRC[(crc ^ (datos[i] ?? 0)) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function crearChunkPng(tipo: string, datos: Buffer): Buffer {
  const longitud = Buffer.alloc(4);
  longitud.writeUInt32BE(datos.length, 0);
  const tipoBuf = Buffer.from(tipo, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(calcularCrc32(Buffer.concat([tipoBuf, datos])), 0);
  return Buffer.concat([longitud, tipoBuf, datos, crcBuf]);
}

export function generarIconoPngPwa(opciones: OpcionesIconoPngPwa): Buffer {
  const { tamano, maskable, brandRgb, canvasRgb } = opciones;
  const [br, bg, bb] = brandRgb;
  const [cr, cg, cb] = canvasRgb;
  const bytesPorFila = 1 + tamano * 4;
  const crudo = Buffer.alloc(bytesPorFila * tamano);

  for (let y = 0; y < tamano; y++) {
    const inicioFila = y * bytesPorFila;
    crudo[inicioFila] = 0;
    const v = (y + 0.5) / tamano;
    for (let x = 0; x < tamano; x++) {
      const u = (x + 0.5) / tamano;
      const offset = inicioFila + 1 + x * 4;
      const enFondo = maskable || dentroRectanguloRedondeado(u, v, 0.1875);
      if (!enFondo) {
        crudo[offset] = 0;
        crudo[offset + 1] = 0;
        crudo[offset + 2] = 0;
        crudo[offset + 3] = 0;
        continue;
      }
      const esTrazo = dentroSimboloRuta(u, v, maskable);
      crudo[offset] = esTrazo ? cr : br;
      crudo[offset + 1] = esTrazo ? cg : bg;
      crudo[offset + 2] = esTrazo ? cb : bb;
      crudo[offset + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamano, 0);
  ihdr.writeUInt32BE(tamano, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    FIRMA_PNG,
    crearChunkPng("IHDR", ihdr),
    crearChunkPng("IDAT", deflateSync(crudo)),
    crearChunkPng("IEND", Buffer.alloc(0)),
  ]);
}

export function inspeccionarCabeceraPng(buffer: Buffer): CabeceraPng {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(FIRMA_PNG)) {
    throw new Error("Firma PNG inválida");
  }
  const tipoChunk = buffer.subarray(12, 16).toString("ascii");
  if (tipoChunk !== "IHDR") {
    throw new Error("Falta el chunk IHDR en el PNG");
  }
  return {
    ancho: buffer.readUInt32BE(16),
    alto: buffer.readUInt32BE(20),
    bitDepth: buffer[24] ?? 0,
    colorType: buffer[25] ?? 0,
  };
}
