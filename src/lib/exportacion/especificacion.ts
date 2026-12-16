/** Encabezados del Excel de la unidad sin columnas identificables (D-33) + conteo agregado. */
export const COLUMNAS_EXCLUIDAS_DIGITACION = [
  "OPERADOR DE TURNO",
  "NOMBRES",
  "APELLIDOS",
  "RUT",
  "EDAD",
  "OBSERVACIONES",
] as const;

export const ENCABEZADOS_HOJA_EXPORTACION = [
  "FECHA",
  "HORA RECEPCION SOLICITUD",
  "CLAVE DE SOLICITUD",
  "SERVICIO CLÍNICO DE ORIGEN",
  "DESTINO SOLICITADO (SERVICIO /UNIDAD)",
  "NRO. FAT",
  "HORA ACTIVACION  MÓVIL",
  "HORA QUE SE EJECUTA EL TRASLADO",
  "Nº DE MOVIL QUE EJECUTA TRASLADO",
  "TIPO MOVIL",
  "BASE QUE EJECUTA TRASLADO",
  "HORA RECEPCION PACIENTE DESTINO",
  "CANTIDAD",
] as const;

export const ENCABEZADOS_CSV_EXPORTACION = ["MES", ...ENCABEZADOS_HOJA_EXPORTACION] as const;

export type EncabezadoHoja = (typeof ENCABEZADOS_HOJA_EXPORTACION)[number];

/** Dos años de meses cubren un cierre anual con su comparación; más se pide en tandas. */
export const MAX_MESES_EXPORTACION = 24;

/** SLA-03 y KPI-P6: entrega en un día hábil como máximo desde el cierre del período. */
export const LIMITE_DIAS_HABILES_ENTREGA = 1;

/** Ancho y color de cada encabezado, copiados de la planilla de la unidad (D-33). CANTIDAD no existe allí: gris. */
export const ESTILO_ENCABEZADO: Record<EncabezadoHoja, { ancho: number; relleno: string }> = {
  FECHA: { ancho: 13, relleno: "FF03A1D4" },
  "HORA RECEPCION SOLICITUD": { ancho: 13, relleno: "FF03A1D4" },
  "CLAVE DE SOLICITUD": { ancho: 13, relleno: "FF03A1D4" },
  "SERVICIO CLÍNICO DE ORIGEN": { ancho: 30, relleno: "FF779DCB" },
  "DESTINO SOLICITADO (SERVICIO /UNIDAD)": { ancho: 34, relleno: "FF00FF00" },
  "NRO. FAT": { ancho: 9, relleno: "FF5C84D7" },
  "HORA ACTIVACION  MÓVIL": { ancho: 13, relleno: "FF5C84D7" },
  "HORA QUE SE EJECUTA EL TRASLADO": { ancho: 13, relleno: "FF5C84D7" },
  "Nº DE MOVIL QUE EJECUTA TRASLADO": { ancho: 14, relleno: "FF5C84D7" },
  "TIPO MOVIL": { ancho: 17, relleno: "FF5C84D7" },
  "BASE QUE EJECUTA TRASLADO": { ancho: 13, relleno: "FF5C84D7" },
  "HORA RECEPCION PACIENTE DESTINO": { ancho: 13, relleno: "FF84E291" },
  CANTIDAD: { ancho: 11, relleno: "FFD9D9D9" },
};

const MESES_ES = [
  "ENERO",
  "FEBRERO",
  "MARZO",
  "ABRIL",
  "MAYO",
  "JUNIO",
  "JULIO",
  "AGOSTO",
  "SEPTIEMBRE",
  "OCTUBRE",
  "NOVIEMBRE",
  "DICIEMBRE",
] as const;

export function nombreHojaMes(ano: number, mes: number): string {
  const indice = mes - 1;
  if (indice < 0 || indice > 11) throw new Error("mes_invalido");
  return `${MESES_ES[indice]} ${ano}`;
}

export function mesCalendarioChile(iso: string): { ano: number; mes: number } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(iso));
  const ano = Number(partes.find((p) => p.type === "year")?.value);
  const mes = Number(partes.find((p) => p.type === "month")?.value);
  if (!Number.isInteger(ano) || !Number.isInteger(mes)) throw new Error("fecha_invalida");
  return { ano, mes };
}

/** Meses calendario (Chile) cubiertos por un rango inclusivo yyyy-mm-dd. */
export function mesesEnRango(desde: string, hasta: string): { ano: number; mes: number; nombre: string }[] {
  const [y0, m0] = desde.split("-").map(Number) as [number, number, number];
  const [y1, m1] = hasta.split("-").map(Number) as [number, number, number];
  const lista: { ano: number; mes: number; nombre: string }[] = [];
  let ano = y0;
  let mes = m0;
  while (ano < y1 || (ano === y1 && mes <= m1)) {
    lista.push({ ano, mes, nombre: nombreHojaMes(ano, mes) });
    mes += 1;
    if (mes > 12) {
      mes = 1;
      ano += 1;
    }
  }
  return lista;
}