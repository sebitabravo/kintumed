import { createHash } from "node:crypto";
import {
  ENCABEZADOS_CSV_EXPORTACION,
  ENCABEZADOS_HOJA_EXPORTACION,
  LIMITE_DIAS_HABILES_ENTREGA,
  MAX_MESES_EXPORTACION,
  mesCalendarioChile,
  mesesEnRango,
  type EncabezadoHoja,
} from "./especificacion.js";

export type FilaOrigenExportacion = {
  recibidaEn: string;
  claveId: number;
  recintoNombre: string;
  tipoMovilNombre: string | null;
  baseCodigo: string | null;
};

export type FilaConteoExportacion = Record<EncabezadoHoja, string>;

export type HojaConteoExportacion = {
  nombre: string;
  filas: FilaConteoExportacion[];
};

const INDICE: Record<EncabezadoHoja, EncabezadoHoja> = Object.fromEntries(
  ENCABEZADOS_HOJA_EXPORTACION.map((c) => [c, c]),
) as Record<EncabezadoHoja, EncabezadoHoja>;

function filaVacia(): FilaConteoExportacion {
  return Object.fromEntries(ENCABEZADOS_HOJA_EXPORTACION.map((c) => [c, ""])) as FilaConteoExportacion;
}

export function agregarConteosPorMes(
  origen: readonly FilaOrigenExportacion[],
  desde: string,
  hasta: string,
): HojaConteoExportacion[] {
  const conteos = new Map<string, Map<string, number>>();
  for (const fila of origen) {
    const { ano, mes } = mesCalendarioChile(fila.recibidaEn);
    const hoja = `${ano}-${String(mes).padStart(2, "0")}`;
    const clave = [
      fila.claveId,
      fila.tipoMovilNombre ?? "",
      fila.baseCodigo ?? "",
      fila.recintoNombre,
    ].join("\u001f");
    const porHoja = conteos.get(hoja) ?? new Map<string, number>();
    porHoja.set(clave, (porHoja.get(clave) ?? 0) + 1);
    conteos.set(hoja, porHoja);
  }

  return mesesEnRango(desde, hasta).map(({ ano, mes, nombre }) => {
    const claveHoja = `${ano}-${String(mes).padStart(2, "0")}`;
    const porHoja = conteos.get(claveHoja);
    const filas: FilaConteoExportacion[] = [];
    if (porHoja) {
      const ordenadas = [...porHoja.entries()].sort(([a], [b]) => {
        const pa = a.split("\u001f");
        const pb = b.split("\u001f");
        const porClave = Number(pa[0]) - Number(pb[0]);
        if (porClave !== 0) return porClave;
        const porTipo = pa[1].localeCompare(pb[1], "es");
        if (porTipo !== 0) return porTipo;
        const porBase = pa[2].localeCompare(pb[2], "es");
        if (porBase !== 0) return porBase;
        return pa[3].localeCompare(pb[3], "es");
      });
      for (const [clave, cantidad] of ordenadas) {
        const [claveId, tipo, base, destino] = clave.split("\u001f");
        const fila = filaVacia();
        fila[INDICE["CLAVE DE SOLICITUD"]] = claveId;
        fila[INDICE["DESTINO SOLICITADO (SERVICIO /UNIDAD)"]] = destino;
        fila[INDICE["TIPO MOVIL"]] = tipo;
        fila[INDICE["BASE QUE EJECUTA TRASLADO"]] = base;
        fila[INDICE["CANTIDAD"]] = String(cantidad);
        filas.push(fila);
      }
    }
    return { nombre, filas };
  });
}

const INICIO_FORMULA = /^[=+\-@\t\r]/;

/** OWASP CSV injection: Excel evalúa como fórmula lo que empieza con = + - @; se antepone un apóstrofo. */
function escaparCsv(valor: string): string {
  const seguro = INICIO_FORMULA.test(valor) ? `'${valor}` : valor;
  if (/[",\n\r]/.test(seguro)) return `"${seguro.replaceAll('"', '""')}"`;
  return seguro;
}

/** El BOM hace que Excel lea el archivo como UTF-8 y no rompa tildes ni la Nº. */
const BOM_UTF8 = "\uFEFF";

export function serializarCsv(hojas: readonly HojaConteoExportacion[]): string {
  const lineas = [ENCABEZADOS_CSV_EXPORTACION.join(",")];
  for (const hoja of hojas) {
    for (const fila of hoja.filas) {
      const celdas = [hoja.nombre, ...ENCABEZADOS_HOJA_EXPORTACION.map((c) => escaparCsv(fila[c]))];
      lineas.push(celdas.join(","));
    }
  }
  return `${BOM_UTF8}${lineas.join("\n")}\n`;
}

export function hashContenido(bytes: Uint8Array | string): string {
  const datos = typeof bytes === "string" ? Buffer.from(bytes, "utf8") : bytes;
  return createHash("sha256").update(datos).digest("hex");
}

const ISO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

export type ValidacionRangoExportacion =
  | { ok: true; desde: string; hasta: string }
  | { ok: false; campos: { campo: string; mensaje: string }[] };

function esFechaCalendario(valor: string): boolean {
  const partes = ISO_FECHA.exec(valor);
  if (!partes) return false;
  const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const fecha = new Date(Date.UTC(ano, mes - 1, dia));
  return fecha.getUTCFullYear() === ano && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia;
}

function mesesCubiertos(desde: string, hasta: string): number {
  const [y0, m0] = desde.split("-").map(Number) as [number, number];
  const [y1, m1] = hasta.split("-").map(Number) as [number, number];
  return (y1 - y0) * 12 + (m1 - m0) + 1;
}

export function validarRangoExportacion(desde: string, hasta: string): ValidacionRangoExportacion {
  const errores: { campo: string; mensaje: string }[] = [];
  if (!esFechaCalendario(desde)) errores.push({ campo: "desde", mensaje: "fecha_invalida" });
  if (!esFechaCalendario(hasta)) errores.push({ campo: "hasta", mensaje: "fecha_invalida" });
  if (errores.length > 0) return { ok: false, campos: errores };
  if (desde > hasta) return { ok: false, campos: [{ campo: "hasta", mensaje: "rango_invertido" }] };
  if (mesesCubiertos(desde, hasta) > MAX_MESES_EXPORTACION) {
    return { ok: false, campos: [{ campo: "hasta", mensaje: "rango_demasiado_largo" }] };
  }
  return { ok: true, desde, hasta };
}

export type FormatoExportacion = "csv" | "xlsx";

export function validarFormatoExportacion(valor: string): FormatoExportacion | null {
  return valor === "csv" || valor === "xlsx" ? valor : null;
}

export function contarFilasDatos(hojas: readonly HojaConteoExportacion[]): number {
  return hojas.reduce((total, hoja) => total + hoja.filas.length, 0);
}

/** Días hábiles entre el día siguiente a `hasta` y `generadoEn` (zona Chile, lun–vie). */
export function diasHabilesDesdeCierrePeriodo(
  hasta: string,
  generadoEn: Date,
): number {
  const [ano, mes, dia] = hasta.split("-").map(Number) as [number, number, number];
  let cursor = new Date(Date.UTC(ano, mes - 1, dia + 1));
  const finPartes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(generadoEn);
  const finY = Number(finPartes.find((p) => p.type === "year")?.value);
  const finM = Number(finPartes.find((p) => p.type === "month")?.value);
  const finD = Number(finPartes.find((p) => p.type === "day")?.value);
  const finUtc = Date.UTC(finY, finM - 1, finD);
  let dias = 0;
  while (cursor.getTime() <= finUtc) {
    const dw = cursor.getUTCDay();
    if (dw >= 1 && dw <= 5) dias += 1;
    cursor = new Date(cursor.getTime() + 86_400_000);
  }
  return dias;
}

export type ResumenMensual = { mes: string; total: number; porClave: Record<number, number> };
export type ResumenExportacion = { claves: number[]; meses: ResumenMensual[] };

/** Totales por mes y por clave para la hoja RESUMEN; las claves salen de los datos y los meses vacíos van en cero. */
export function resumirPorMes(hojas: readonly HojaConteoExportacion[]): ResumenExportacion {
  const vistas = new Set<number>();
  for (const hoja of hojas) {
    for (const fila of hoja.filas) vistas.add(Number(fila["CLAVE DE SOLICITUD"]));
  }
  const claves = [...vistas].sort((a, b) => a - b);
  const meses = hojas.map((hoja) => {
    const porClave: Record<number, number> = Object.fromEntries(claves.map((clave) => [clave, 0]));
    let total = 0;
    for (const fila of hoja.filas) {
      const cantidad = Number(fila["CANTIDAD"]);
      porClave[Number(fila["CLAVE DE SOLICITUD"])] += cantidad;
      total += cantidad;
    }
    return { mes: hoja.nombre, total, porClave };
  });
  return { claves, meses };
}

export type PlazoEntrega = { diasHabiles: number; cumple: boolean };

/** SLA-03 y KPI-P6: ¿se generó el archivo dentro del límite de días hábiles desde el cierre del período? */
export function evaluarPlazoEntrega(hasta: string, generadoEn: Date): PlazoEntrega {
  const diasHabiles = diasHabilesDesdeCierrePeriodo(hasta, generadoEn);
  return { diasHabiles, cumple: diasHabiles <= LIMITE_DIAS_HABILES_ENTREGA };
}

export function contenidoSinCodigoPaciente(texto: string): boolean {
  return !/\bPAC-[0-9]+\b/i.test(texto);
}