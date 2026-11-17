import { inflateSync, deflateSync } from "node:zlib";
import {
  ENCABEZADOS_HOJA_EXPORTACION,
  type EncabezadoHoja,
} from "./especificacion.js";
import type { HojaConteoExportacion } from "./agregar.js";

function escaparXml(texto: string): string {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function columnaLetra(indice: number): string {
  let n = indice;
  let resultado = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    resultado = String.fromCharCode(65 + resto) + resultado;
    n = Math.floor((n - 1) / 26);
  }
  return resultado;
}

function filaXml(indiceFila: number, valores: string[]): string {
  const celdas = valores
    .map((valor, i) => {
      const ref = `${columnaLetra(i + 1)}${indiceFila}`;
      if (valor === "") return `<c r="${ref}"/>`;
      return `<c r="${ref}" t="inlineStr"><is><t>${escaparXml(valor)}</t></is></c>`;
    })
    .join("");
  return `<row r="${indiceFila}">${celdas}</row>`;
}

function hojaXml(hoja: HojaConteoExportacion): string {
  const filas = [
    filaXml(1, [...ENCABEZADOS_HOJA_EXPORTACION]),
    ...hoja.filas.map((fila, i) =>
      filaXml(i + 2, ENCABEZADOS_HOJA_EXPORTACION.map((c: EncabezadoHoja) => fila[c])),
    ),
  ];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData>${filas.join("")}</sheetData>
</worksheet>`;
}

type EntradaZip = { nombre: string; datos: Uint8Array };

function crc32(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let k = 0; k < 8; k += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function crearZip(archivos: EntradaZip[]): Uint8Array {
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const archivo of archivos) {
    const comprimido = deflateSync(archivo.datos, { level: 9 });
    const nombreBytes = Buffer.from(archivo.nombre, "utf8");
    const local = Buffer.alloc(30 + nombreBytes.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc32(comprimido), 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(archivo.datos.length, 22);
    local.writeUInt16LE(nombreBytes.length, 26);
    local.writeUInt16LE(0, 28);
    nombreBytes.copy(local, 30);
    partes.push(local, comprimido);

    const cd = Buffer.alloc(46 + nombreBytes.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(crc32(comprimido), 16);
    cd.writeUInt32LE(comprimido.length, 20);
    cd.writeUInt32LE(archivo.datos.length, 24);
    cd.writeUInt16LE(nombreBytes.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    nombreBytes.copy(cd, 46);
    central.push(cd);

    offset += local.length + comprimido.length;
  }

  const centralSize = central.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(0, 4);
  fin.writeUInt16LE(0, 6);
  fin.writeUInt16LE(archivos.length, 8);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(centralSize, 12);
  fin.writeUInt32LE(offset, 16);
  fin.writeUInt16LE(0, 20);

  const total = partes.reduce((s, b) => s + b.length, 0) + centralSize + fin.length;
  const salida = new Uint8Array(total);
  let pos = 0;
  for (const parte of partes) {
    salida.set(parte, pos);
    pos += parte.length;
  }
  for (const parte of central) {
    salida.set(parte, pos);
    pos += parte.length;
  }
  salida.set(fin, pos);
  return salida;
}

const TIPOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

const RELS_RAIZ = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="1"><font/></fonts>
<fills count="1"><fill><patternFill patternType="none"/></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="1"><xf/></cellXfs>
</styleSheet>`;

export function serializarXlsx(hojas: readonly HojaConteoExportacion[]): Uint8Array {
  const archivos: EntradaZip[] = [
    { nombre: "[Content_Types].xml", datos: Buffer.from(TIPOS, "utf8") },
    { nombre: "_rels/.rels", datos: Buffer.from(RELS_RAIZ, "utf8") },
    { nombre: "xl/styles.xml", datos: Buffer.from(STYLES, "utf8") },
  ];

  const relsHojas = hojas
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join("");
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${relsHojas}
<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
  archivos.push({ nombre: "xl/_rels/workbook.xml.rels", datos: Buffer.from(workbookRels, "utf8") });

  const sheets = hojas
    .map((hoja, i) => `<sheet name="${escaparXml(hoja.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("");
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${sheets}</sheets>
</workbook>`;
  archivos.push({ nombre: "xl/workbook.xml", datos: Buffer.from(workbook, "utf8") });

  hojas.forEach((hoja, i) => {
    archivos.push({
      nombre: `xl/worksheets/sheet${i + 1}.xml`,
      datos: Buffer.from(hojaXml(hoja), "utf8"),
    });
  });

  return crearZip(archivos);
}

function extraerXmlHojas(bytes: Uint8Array): string[] {
  const hojas: string[] = [];
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 30 < bytes.length) {
    const firma = vista.getUint32(offset, true);
    if (firma !== 0x04034b50) break;
    const metodo = vista.getUint16(offset + 8, true);
    const comprimido = vista.getUint32(offset + 18, true);
    const nombreLen = vista.getUint16(offset + 26, true);
    const extraLen = vista.getUint16(offset + 28, true);
    const inicioNombre = offset + 30;
    const nombre = Buffer.from(bytes.subarray(inicioNombre, inicioNombre + nombreLen)).toString("utf8");
    const inicioDatos = inicioNombre + nombreLen + extraLen;
    const trozo = bytes.subarray(inicioDatos, inicioDatos + comprimido);
    if (nombre.startsWith("xl/worksheets/sheet") && metodo === 8) {
      hojas.push(inflateSync(trozo).toString("utf8"));
    }
    offset = inicioDatos + comprimido;
  }
  return hojas;
}

export function leerEncabezadosDesdeXlsx(bytes: Uint8Array): string[][] {
  return extraerXmlHojas(bytes).map((texto) => {
    const fila = texto.match(/<row r="1">([\s\S]*?)<\/row>/)?.[1] ?? "";
    const celdas: string[] = [];
    const celdaRegex = /<t>([^<]*)<\/t>/g;
    let celda: RegExpExecArray | null;
    while ((celda = celdaRegex.exec(fila)) !== null) {
      celdas.push(celda[1]);
    }
    return celdas;
  });
}