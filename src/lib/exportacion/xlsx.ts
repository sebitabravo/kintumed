import { deflateRawSync, inflateRawSync } from "node:zlib";
import {
  ENCABEZADOS_HOJA_EXPORTACION,
  ESTILO_ENCABEZADO,
  type EncabezadoHoja,
} from "./especificacion.js";
import { resumirPorMes, type HojaConteoExportacion, type ResumenExportacion } from "./agregar.js";

const COLUMNAS_NUMERICAS: ReadonlySet<EncabezadoHoja> = new Set(["CLAVE DE SOLICITUD", "CANTIDAD"]);
const RELLENOS = [...new Set(ENCABEZADOS_HOJA_EXPORTACION.map((c) => ESTILO_ENCABEZADO[c].relleno))];

/** El estilo 0 es el de las celdas de datos; los encabezados usan 1..N según su relleno. */
const estiloDeEncabezado = (columna: EncabezadoHoja): number => 1 + RELLENOS.indexOf(ESTILO_ENCABEZADO[columna].relleno);

/** Estilo de la fila TOTAL: va justo después de los estilos de encabezado. */
const ESTILO_TOTAL = RELLENOS.length + 1;
const COLUMNA_CANTIDAD = columnaLetra(ENCABEZADOS_HOJA_EXPORTACION.indexOf("CANTIDAD") + 1);
const COLUMNA_BASE = columnaLetra(ENCABEZADOS_HOJA_EXPORTACION.indexOf("BASE QUE EJECUTA TRASLADO") + 1);
const NOMBRE_HOJA_RESUMEN = "RESUMEN";

const NS_HOJA = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
// Impresión: carta horizontal, todo el ancho en una hoja y encabezado repetido en cada página.
const AJUSTE_PAGINA = "<sheetPr><pageSetUpPr fitToPage=\"1\"/></sheetPr>";
const PIE_PAGINA =
  '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/>' +
  '<pageSetup paperSize="1" orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
  "<headerFooter><oddFooter>&amp;LKintumed - &amp;A&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter>";
const TIPO_HOJA = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";

// eslint-disable-next-line no-control-regex
const CONTROL_XML_PROHIBIDO = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

function escaparXml(texto: string): string {
  return texto
    .replace(CONTROL_XML_PROHIBIDO, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function desescaparXml(texto: string): string {
  return texto
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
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

function celdaXml(
  ref: string,
  valor: string,
  opciones: { estilo?: number; numerica?: boolean; formula?: string } = {},
): string {
  const estilo = opciones.estilo ? ` s="${opciones.estilo}"` : "";
  if (opciones.formula) return `<c r="${ref}"${estilo}><f>${opciones.formula}</f><v>${valor}</v></c>`;
  if (valor === "") return `<c r="${ref}"${estilo}/>`;
  if (opciones.numerica && /^\d+$/.test(valor)) return `<c r="${ref}"${estilo}><v>${valor}</v></c>`;
  return `<c r="${ref}"${estilo} t="inlineStr"><is><t xml:space="preserve">${escaparXml(valor)}</t></is></c>`;
}

function filaEncabezadoXml(): string {
  const celdas = ENCABEZADOS_HOJA_EXPORTACION.map((columna, i) =>
    celdaXml(`${columnaLetra(i + 1)}1`, columna, { estilo: estiloDeEncabezado(columna) }),
  ).join("");
  return `<row r="1" ht="76" customHeight="1">${celdas}</row>`;
}

function filaDatosXml(indiceFila: number, hoja: HojaConteoExportacion["filas"][number]): string {
  const celdas = ENCABEZADOS_HOJA_EXPORTACION.map((columna, i) =>
    celdaXml(`${columnaLetra(i + 1)}${indiceFila}`, hoja[columna], { numerica: COLUMNAS_NUMERICAS.has(columna) }),
  ).join("");
  return `<row r="${indiceFila}">${celdas}</row>`;
}

function hojaXml(hoja: HojaConteoExportacion): string {
  const columnas = ENCABEZADOS_HOJA_EXPORTACION.map(
    (columna, i) =>
      `<col min="${i + 1}" max="${i + 1}" width="${ESTILO_ENCABEZADO[columna].ancho}" customWidth="1"/>`,
  ).join("");
  const filas = [filaEncabezadoXml(), ...hoja.filas.map((fila, i) => filaDatosXml(i + 2, fila))];
  const ultimaFila = hoja.filas.length + 1;
  let filtro = "";
  let avisos = "";
  if (hoja.filas.length > 0) {
    const total = hoja.filas.reduce((suma, fila) => suma + Number(fila["CANTIDAD"]), 0);
    const ref = `${COLUMNA_CANTIDAD}${ultimaFila + 1}`;
    // Las celdas intermedias existen solo para que el borde del total cruce toda la fila.
    const vacias = ENCABEZADOS_HOJA_EXPORTACION.slice(1, -1).map((_, i) => columnaLetra(i + 2));
    const formula = `SUM(${COLUMNA_CANTIDAD}2:${COLUMNA_CANTIDAD}${ultimaFila})`;
    filas.push(
      `<row r="${ultimaFila + 1}">${celdaXml(`A${ultimaFila + 1}`, "TOTAL", { estilo: ESTILO_TOTAL })}` +
        vacias.map((letra) => celdaXml(`${letra}${ultimaFila + 1}`, "", { estilo: ESTILO_TOTAL })).join("") +
        `${celdaXml(ref, String(total), { estilo: ESTILO_TOTAL, formula })}</row>`,
    );
    // La base es un código: sin esto Excel la marca en verde como «número guardado como texto».
    avisos = `<ignoredErrors><ignoredError sqref="${COLUMNA_BASE}2:${COLUMNA_BASE}${ultimaFila}" ` +
      `numberStoredAsText="1"/></ignoredErrors>`;
    filtro = `<autoFilter ref="A1:${columnaLetra(ENCABEZADOS_HOJA_EXPORTACION.length)}${ultimaFila}"/>`;
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="${NS_HOJA}">
${AJUSTE_PAGINA}<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${columnas}</cols>
<sheetData>${filas.join("")}</sheetData>${filtro}${PIE_PAGINA}${avisos}
</worksheet>`;
}

function hojaResumenXml(resumen: ResumenExportacion): string {
  const encabezados = ["MES", "TOTAL SOLICITUDES", ...resumen.claves.map((clave) => `CLAVE ${clave}`)];
  const estiloEncabezado = estiloDeEncabezado("CANTIDAD");
  const columnas = encabezados
    .map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${i === 0 ? 20 : 14}" customWidth="1"/>`)
    .join("");
  const filaEncabezado = `<row r="1" ht="30" customHeight="1">${encabezados
    .map((texto, i) => celdaXml(`${columnaLetra(i + 1)}1`, texto, { estilo: estiloEncabezado }))
    .join("")}</row>`;

  const filasMes = resumen.meses.map((mes, i) => {
    const fila = i + 2;
    const valores = [mes.total, ...resumen.claves.map((clave) => mes.porClave[clave] ?? 0)];
    const celdas = valores.map((valor, j) => celdaXml(`${columnaLetra(j + 2)}${fila}`, String(valor), { numerica: true }));
    return `<row r="${fila}">${celdaXml(`A${fila}`, mes.mes)}${celdas.join("")}</row>`;
  });

  const ultimaFila = resumen.meses.length + 1;
  const filaTotal = ultimaFila + 1;
  const sumas = [resumen.meses.reduce((s, m) => s + m.total, 0)];
  for (const clave of resumen.claves) sumas.push(resumen.meses.reduce((s, m) => s + (m.porClave[clave] ?? 0), 0));
  const celdasTotal = sumas.map((suma, j) => {
    const letra = columnaLetra(j + 2);
    return celdaXml(`${letra}${filaTotal}`, String(suma), {
      estilo: ESTILO_TOTAL,
      formula: `SUM(${letra}2:${letra}${ultimaFila})`,
    });
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="${NS_HOJA}">
${AJUSTE_PAGINA}<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${columnas}</cols>
<sheetData>${filaEncabezado}${filasMes.join("")}<row r="${filaTotal}">${celdaXml(`A${filaTotal}`, "TOTAL", { estilo: ESTILO_TOTAL })}${celdasTotal.join("")}</row></sheetData>${PIE_PAGINA}
</worksheet>`;
}

const lado = (nombre: string, estilo: string): string =>
  `<${nombre} style="${estilo}"><color rgb="FFB4B7C9"/></${nombre}>`;
const BORDE_CELDA = `<border>${["left", "right", "top", "bottom"].map((n) => lado(n, "thin")).join("")}<diagonal/></border>`;
const BORDE_TOTAL = `<border><left/><right/><top style="medium"><color rgb="FF000000"/></top><bottom/><diagonal/></border>`;

function estilosXml(): string {
  const rellenos = RELLENOS.map(
    (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`,
  ).join("");
  const formatos = RELLENOS.map(
    (_, i) =>
      `<xf numFmtId="0" fontId="1" fillId="${i + 2}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`,
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="${NS_HOJA}">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="${RELLENOS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${rellenos}</fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>${BORDE_CELDA}${BORDE_TOTAL}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${RELLENOS.length + 2}"><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>${formatos}<xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

type EntradaZip = { nombre: string; datos: Uint8Array };

const TABLA_CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(datos: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of datos) crc = (TABLA_CRC[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** 1980-01-01 00:00: fecha fija y válida para que el archivo sea reproducible byte a byte. */
const DOS_HORA = 0;
const DOS_FECHA = (0 << 9) | (1 << 5) | 1;

function crearZip(archivos: EntradaZip[]): Uint8Array {
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const archivo of archivos) {
    const comprimido = deflateRawSync(archivo.datos, { level: 9 });
    const crc = crc32(archivo.datos);
    const nombreBytes = Buffer.from(archivo.nombre, "utf8");

    const local = Buffer.alloc(30 + nombreBytes.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(DOS_HORA, 10);
    local.writeUInt16LE(DOS_FECHA, 12);
    local.writeUInt32LE(crc, 14);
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
    cd.writeUInt16LE(DOS_HORA, 12);
    cd.writeUInt16LE(DOS_FECHA, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comprimido.length, 20);
    cd.writeUInt32LE(archivo.datos.length, 24);
    cd.writeUInt16LE(nombreBytes.length, 28);
    cd.writeUInt32LE(offset, 42);
    nombreBytes.copy(cd, 46);
    central.push(cd);

    offset += local.length + comprimido.length;
  }

  const centralSize = central.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(archivos.length, 8);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(centralSize, 12);
  fin.writeUInt32LE(offset, 16);

  return Buffer.concat([...partes, ...central, fin]);
}

function tiposDeContenido(totalHojas: number): string {
  const hojas = Array.from(
    { length: totalHojas },
    (_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TIPO_HOJA}"/>`,
  ).join("\n");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${hojas}
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;
}

const RELS_RAIZ = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

export function serializarXlsx(hojasMensuales: readonly HojaConteoExportacion[]): Uint8Array {
  const hojas = [...hojasMensuales, { nombre: NOMBRE_HOJA_RESUMEN, filas: [] }];
  const relsHojas = hojas
    .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS_REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join("");
  const relsLibro = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${relsHojas}
<Relationship Id="rId${hojas.length + 1}" Type="${NS_REL}/styles" Target="styles.xml"/>
</Relationships>`;

  const sheets = hojas
    .map((hoja, i) => `<sheet name="${escaparXml(hoja.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("");
  const titulosImpresion = hojas
    .map((hoja, i) =>
      `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${escaparXml(hoja.nombre)}'!$1:$1</definedName>`)
    .join("");
  const libro = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="${NS_HOJA}" xmlns:r="${NS_REL}">
<sheets>${sheets}</sheets>
<definedNames>${titulosImpresion}</definedNames>
</workbook>`;

  const texto = (contenido: string): Uint8Array => Buffer.from(contenido, "utf8");
  return crearZip([
    { nombre: "[Content_Types].xml", datos: texto(tiposDeContenido(hojas.length)) },
    { nombre: "_rels/.rels", datos: texto(RELS_RAIZ) },
    { nombre: "xl/styles.xml", datos: texto(estilosXml()) },
    { nombre: "xl/_rels/workbook.xml.rels", datos: texto(relsLibro) },
    { nombre: "xl/workbook.xml", datos: texto(libro) },
    ...hojasMensuales.map((hoja, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, datos: texto(hojaXml(hoja)) })),
    {
      nombre: `xl/worksheets/sheet${hojas.length}.xml`,
      datos: texto(hojaResumenXml(resumirPorMes(hojasMensuales))),
    },
  ]);
}

/** Lee el directorio central y verifica tamaño y CRC-32 de cada entrada; cualquier desvío es `xlsx_corrupto`. */
function leerEntradas(bytes: Uint8Array): Map<string, string> {
  try {
    const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const fin = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (fin < 0) throw new Error("sin_fin_de_directorio");
    const total = buf.readUInt16LE(fin + 10);
    let pos = buf.readUInt32LE(fin + 16);
    const entradas = new Map<string, string>();
    for (let i = 0; i < total; i += 1) {
      if (buf.readUInt32LE(pos) !== 0x02014b50) throw new Error("directorio_invalido");
      const crc = buf.readUInt32LE(pos + 16);
      const comprimido = buf.readUInt32LE(pos + 20);
      const original = buf.readUInt32LE(pos + 24);
      const largoNombre = buf.readUInt16LE(pos + 28);
      const largoExtra = buf.readUInt16LE(pos + 30);
      const largoComentario = buf.readUInt16LE(pos + 32);
      const local = buf.readUInt32LE(pos + 42);
      const nombre = buf.toString("utf8", pos + 46, pos + 46 + largoNombre);
      if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error("cabecera_local_invalida");
      const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const datos = inflateRawSync(buf.subarray(inicio, inicio + comprimido));
      if (datos.length !== original || crc32(datos) !== crc) throw new Error("crc_invalido");
      entradas.set(nombre, datos.toString("utf8"));
      pos += 46 + largoNombre + largoExtra + largoComentario;
    }
    return entradas;
  } catch {
    throw new Error("xlsx_corrupto");
  }
}

const NOMBRE_HOJA = /^xl\/worksheets\/sheet(\d+)\.xml$/;

export function leerEncabezadosDesdeXlsx(bytes: Uint8Array): string[][] {
  const hojas = [...leerEntradas(bytes)]
    .map(([nombre, xml]) => ({ n: Number(NOMBRE_HOJA.exec(nombre)?.[1] ?? NaN), xml }))
    .filter((hoja) => Number.isInteger(hoja.n))
    .sort((a, b) => a.n - b.n);
  return hojas.map(({ xml }) => {
    const fila = xml.match(/<row r="1"[^>]*>([\s\S]*?)<\/row>/)?.[1] ?? "";
    return [...fila.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => desescaparXml(m[1] as string));
  });
}

/** Contenido descomprimido de todo el libro, para verificar que no hay columnas ni datos prohibidos. */
export function extraerTextoXlsx(bytes: Uint8Array): string {
  return [...leerEntradas(bytes).values()].join("\n");
}
