// Serialización CSV segura de la auditoría de accesos (RF-17, CU-15).
// Dominio puro: agrega BOM UTF-8 para Excel en español, escapa RFC 4180 y neutraliza fórmulas OWASP.
import { formatearFechaHora } from "@/lib/solicitud/historial";
import { RESULTADOS_AUDITORIA, type OpcionResultadoAuditoria } from "./resultados";

export interface FilaCsvAuditoria {
  ocurridoEn: string;
  actor: { nombreVisible: string } | null;
  accion: string;
  recurso: string | null;
  resultado: string;
}

const ENCABEZADOS = ["Fecha y hora", "Actor", "Acción", "Recurso", "Resultado"] as const;
const PREFIJO_FORMULA = /^[=+\-@\t\r]/;
const OPCIONES_RESULTADO: readonly OpcionResultadoAuditoria[] = Object.values(RESULTADOS_AUDITORIA);

function etiquetaResultadoCsv(resultado: string): string {
  const opcion = OPCIONES_RESULTADO.find((item) => item.valores.includes(resultado));
  return opcion?.etiqueta ?? resultado;
}

export function escaparCeldaCsv(valor: string): string {
  const neutralizado = PREFIJO_FORMULA.test(valor) ? `'${valor}` : valor;
  if (/[",\n\r]/.test(neutralizado)) {
    return `"${neutralizado.replaceAll('"', '""')}"`;
  }
  return neutralizado;
}

export function serializarCsvAuditoria(filas: readonly FilaCsvAuditoria[]): string {
  const lineas: string[] = [ENCABEZADOS.map(escaparCeldaCsv).join(",")];
  for (const fila of filas) {
    const fecha = Number.isFinite(Date.parse(fila.ocurridoEn))
      ? formatearFechaHora(fila.ocurridoEn)
      : fila.ocurridoEn;
    const actor = fila.actor?.nombreVisible ?? "Sin cuenta asociada";
    const recurso = fila.recurso ?? "Sin recurso";
    const resultado = etiquetaResultadoCsv(fila.resultado);
    lineas.push([fecha, actor, fila.accion, recurso, resultado].map(escaparCeldaCsv).join(","));
  }
  return `\uFEFF${lineas.join("\r\n")}\r\n`;
}
