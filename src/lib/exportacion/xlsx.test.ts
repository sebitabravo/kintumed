import { readFileSync } from "node:fs";
import { crc32, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { agregarConteosPorMes } from "./agregar.js";
import { COLUMNAS_EXCLUIDAS_DIGITACION, ENCABEZADOS_HOJA_EXPORTACION } from "./especificacion.js";
import { extraerTextoXlsx, leerEncabezadosDesdeXlsx, serializarXlsx } from "./xlsx.js";

const ORIGEN = [
  {
    recibidaEn: "2026-11-03T15:00:00.000Z",
    claveId: 6,
    recintoNombre: "DOMICILIO TEMUCO",
    tipoMovilNombre: "BASICO",
    baseCodigo: "13",
  },
  {
    recibidaEn: "2026-11-03T18:00:00.000Z",
    claveId: 6,
    recintoNombre: "DOMICILIO TEMUCO",
    tipoMovilNombre: "BASICO",
    baseCodigo: "13",
  },
] as const;

/** Lector ZIP independiente de `xlsx.ts`: si el escritor y el lector compartieran el error, este lo delata. */
function leerZip(bytes: Uint8Array): Map<string, string> {
  const buf = Buffer.from(bytes);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(eocd).toBeGreaterThanOrEqual(0);
  const total = buf.readUInt16LE(eocd + 10);
  let pos = buf.readUInt32LE(eocd + 16);
  const entradas = new Map<string, string>();
  for (let i = 0; i < total; i += 1) {
    expect(buf.readUInt32LE(pos)).toBe(0x02014b50);
    const metodo = buf.readUInt16LE(pos + 10);
    const crc = buf.readUInt32LE(pos + 16);
    const comprimido = buf.readUInt32LE(pos + 20);
    const sinComprimir = buf.readUInt32LE(pos + 24);
    const largoNombre = buf.readUInt16LE(pos + 28);
    const largoExtra = buf.readUInt16LE(pos + 30);
    const largoComentario = buf.readUInt16LE(pos + 32);
    const local = buf.readUInt32LE(pos + 42);
    const nombre = buf.toString("utf8", pos + 46, pos + 46 + largoNombre);
    expect(metodo).toBe(8);
    expect(buf.readUInt32LE(local)).toBe(0x04034b50);
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const datos = inflateRawSync(buf.subarray(inicio, inicio + comprimido));
    expect(datos.length).toBe(sinComprimir);
    expect(crc32(datos)).toBe(crc);
    entradas.set(nombre, datos.toString("utf8"));
    pos += 46 + largoNombre + largoExtra + largoComentario;
  }
  return entradas;
}

function encabezadosDeLaEspecificacion(): string[] {
  const md = readFileSync(new URL("../../../docs/especificacion-exportacion.md", import.meta.url), "utf8");
  const seccion = md.split("## Columnas del encabezado")[1]?.split("\n## ")[0] ?? "";
  return [...seccion.matchAll(/^\d+\. `([^`]+)`/gm)].map((m) => m[1] as string);
}

describe("serializarXlsx", () => {
  const hojas = agregarConteosPorMes(ORIGEN, "2026-10-01", "2026-11-30");
  const bytes = serializarXlsx(hojas);
  const zip = leerZip(bytes);

  it("produce un ZIP con deflate crudo y CRC-32 de los datos sin comprimir", () => {
    expect([...zip.keys()]).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/styles.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
      "xl/worksheets/sheet2.xml",
      "xl/worksheets/sheet3.xml",
    ]);
  });

  it("declara el tipo de contenido de cada hoja y los estilos", () => {
    const tipos = zip.get("[Content_Types].xml") ?? "";
    for (const n of [1, 2, 3]) {
      expect(tipos).toContain(
        `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      );
    }
    expect(zip.get("xl/styles.xml")).toContain('<cellStyle name="Normal"');
  });

  it("nombra las hojas por mes y en orden cronológico", () => {
    const libro = zip.get("xl/workbook.xml") ?? "";
    expect([...libro.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "OCTUBRE 2026",
      "NOVIEMBRE 2026",
      "RESUMEN",
    ]);
  });

  it("congela la fila de encabezados y fija anchos de columna", () => {
    const hoja = zip.get("xl/worksheets/sheet2.xml") ?? "";
    expect(hoja).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(hoja).toContain("<cols>");
  });

  it("escribe clave y cantidad como números", () => {
    const hoja = zip.get("xl/worksheets/sheet2.xml") ?? "";
    expect(hoja).toMatch(/<c r="C2"[^>]*><v>6<\/v><\/c>/);
    expect(hoja).toMatch(/<c r="M2"[^>]*><v>2<\/v><\/c>/);
  });

  it("coincide con la especificación documentada, en nombre y orden", () => {
    expect(encabezadosDeLaEspecificacion()).toEqual([...ENCABEZADOS_HOJA_EXPORTACION]);
    const hojasMensuales = leerEncabezadosDesdeXlsx(bytes).slice(0, -1);
    expect(hojasMensuales).toHaveLength(2);
    for (const encabezados of hojasMensuales) {
      expect(encabezados).toEqual(encabezadosDeLaEspecificacion());
    }
  });

  it("no contiene columnas excluidas ni códigos de paciente en el contenido descomprimido", () => {
    const texto = extraerTextoXlsx(bytes);
    for (const excluida of COLUMNAS_EXCLUIDAS_DIGITACION) expect(texto).not.toContain(excluida);
    expect(texto).not.toMatch(/\bPAC-[0-9]+\b/i);
  });

  it("agrega filtros y fila de total solo en los meses con datos", () => {
    const octubre = zip.get("xl/worksheets/sheet1.xml") ?? "";
    expect(octubre).not.toContain("<autoFilter");
    expect(octubre).not.toContain("TOTAL");

    const noviembre = zip.get("xl/worksheets/sheet2.xml") ?? "";
    expect(noviembre).toContain('<autoFilter ref="A1:M2"/>');
    expect(noviembre).toMatch(/<c r="A3"[^>]*t="inlineStr"><is><t[^>]*>TOTAL<\/t><\/is><\/c>/);
    expect(noviembre).toMatch(/<c r="M3"[^>]*><f>SUM\(M2:M2\)<\/f><v>2<\/v><\/c>/);
  });

  it("incluye una hoja RESUMEN con totales por mes y por clave", () => {
    const resumen = zip.get("xl/worksheets/sheet3.xml") ?? "";
    expect(leerEncabezadosDesdeXlsx(bytes)[2]).toEqual(["MES", "TOTAL SOLICITUDES", "CLAVE 6"]);
    expect(resumen).toMatch(/<c r="A3"[^>]*t="inlineStr"><is><t[^>]*>NOVIEMBRE 2026<\/t><\/is><\/c>/);
    expect(resumen).toMatch(/<c r="B2"[^>]*><v>0<\/v><\/c>/);
    expect(resumen).toMatch(/<c r="B3"[^>]*><v>2<\/v><\/c>/);
    expect(resumen).toMatch(/<c r="C3"[^>]*><v>2<\/v><\/c>/);
    expect(resumen).toMatch(/<c r="B4"[^>]*><f>SUM\(B2:B3\)<\/f><v>2<\/v><\/c>/);
  });

  it("queda lista para imprimir: horizontal, una hoja de ancho y encabezado repetido", () => {
    for (const [nombre, xml] of zip) {
      if (!nombre.startsWith("xl/worksheets/")) continue;
      expect(xml, nombre).toContain('<pageSetup paperSize="1" orientation="landscape" fitToWidth="1" fitToHeight="0"/>');
      // El orden de los elementos es parte del esquema: fuera de lugar, Excel ofrece reparar el archivo.
      const orden = ["<sheetPr>", "<sheetViews>", "<cols>", "<sheetData>", "<pageMargins", "<pageSetup", "<headerFooter>"];
      const posiciones = orden.map((etiqueta) => xml.indexOf(etiqueta));
      expect(posiciones.every((posicion) => posicion >= 0)).toBe(true);
      expect(posiciones).toEqual([...posiciones].sort((a, b) => a - b));
    }
    expect(zip.get("xl/workbook.xml")).toContain(`<definedName name="_xlnm.Print_Titles" localSheetId="0">`);
  });

  it("es reproducible byte a byte", () => {
    expect(Buffer.from(serializarXlsx(hojas)).equals(Buffer.from(bytes))).toBe(true);
  });

  it("rechaza un archivo con el contenido alterado", () => {
    const dañado = new Uint8Array(bytes);
    dañado[55] = (dañado[55] ?? 0) ^ 0xff;
    expect(() => leerEncabezadosDesdeXlsx(dañado)).toThrow("xlsx_corrupto");
  });

  it("mantiene integridad OOXML en relaciones y no filtra metadatos locales ni rutas del sistema", () => {
    const rels = zip.get("xl/_rels/workbook.xml.rels") ?? "";
    const hojasZip = [...zip.keys()].filter((nombre) => /^xl\/worksheets\/sheet\d+\.xml$/.test(nombre));
    expect(hojasZip).toHaveLength(3);
    for (const hoja of hojasZip) {
      expect(rels).toContain(`Target="worksheets/${hoja.split("/").at(-1)}"`);
    }
    for (const [nombre, contenido] of zip.entries()) {
      expect(contenido.startsWith("<?xml"), `${nombre} debe iniciar con cabecera XML`).toBe(true);
      expect(contenido).not.toMatch(/\/Users\/|C:\\\\Users|docProps\/core\.xml/i);
    }
  });

  it("elimina caracteres de control inválidos en XML 1.0 antes de escribir celdas", () => {
    const hojaBase = agregarConteosPorMes([ORIGEN[0]], "2026-11-01", "2026-11-30");
    hojaBase[0]!.filas[0]!["DESTINO SOLICITADO (SERVICIO /UNIDAD)"] = "H.\u0000\u0008\u000b\u001f TEMUCO";
    const salida = leerZip(serializarXlsx(hojaBase)).get("xl/worksheets/sheet1.xml") ?? "";
    expect(salida).toContain("H. TEMUCO");
    expect([...salida].some((c) => c.charCodeAt(0) < 0x20 && !"\t\n\r".includes(c))).toBe(false);
  });
});
