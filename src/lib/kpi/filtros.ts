// Dominio puro: no importa Astro, Supabase ni el navegador (D-03).
import { z } from "zod";
import type { UserRole } from "@/db/enums";

export const UMBRAL_CELDA_BAJA = 5;

export type FiltrosIndicadores = {
  desde?: string;
  hasta?: string;
  claveId?: number;
};

export type PeriodosComparablesKpi = {
  actual: Required<Pick<FiltrosIndicadores, "desde" | "hasta">> & Pick<FiltrosIndicadores, "claveId">;
  anterior: Required<Pick<FiltrosIndicadores, "desde" | "hasta">> & Pick<FiltrosIndicadores, "claveId">;
};

const FORMATO_FECHA_ACTUAL_CHILE = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function fechaActualChile(instante: Date): string {
  const partes = FORMATO_FECHA_ACTUAL_CHILE.formatToParts(instante);
  const parte = (tipo: string): string => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${parte("year")}-${parte("month")}-${parte("day")}`;
}

function desplazarFecha(fecha: string, dias: number): string {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  return new Date(Date.UTC(anio!, mes! - 1, dia! + dias)).toISOString().slice(0, 10);
}

function contarDiasInclusivos(desde: string, hasta: string): number {
  const inicio = Date.parse(`${desde}T00:00:00.000Z`);
  const fin = Date.parse(`${hasta}T00:00:00.000Z`);
  return Math.floor((fin - inicio) / 86_400_000) + 1;
}

export function calcularPeriodosComparables(
  filtros: FiltrosIndicadores,
  hoyChile: string,
): PeriodosComparablesKpi {
  const hasta = filtros.hasta ?? hoyChile;
  const desde = filtros.desde ?? desplazarFecha(hasta, -29);
  const duracion = contarDiasInclusivos(desde, hasta);
  const hastaAnterior = desplazarFecha(desde, -1);
  const desdeAnterior = desplazarFecha(hastaAnterior, -(duracion - 1));
  const clave = filtros.claveId === undefined ? {} : { claveId: filtros.claveId };

  return {
    actual: { desde, hasta, ...clave },
    anterior: { desde: desdeAnterior, hasta: hastaAnterior, ...clave },
  };
}

export type ErrorFiltroIndicadores = {
  campo: "desde" | "hasta" | "claveId";
  mensaje: string;
};

export type ResultadoValidacionFiltros =
  | { ok: true; filtros: FiltrosIndicadores }
  | { ok: false; errores: ErrorFiltroIndicadores[] };

const FECHA_ISO_CORTA = /^\d{4}-\d{2}-\d{2}$/;

const fechaValida = (valor: string): boolean => {
  if (!FECHA_ISO_CORTA.test(valor)) return false;
  const [anio, mes, dia] = valor.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio!, mes! - 1, dia!));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes! - 1 &&
    fecha.getUTCDate() === dia
  );
};

export const esquemaFecha = z
  .string()
  .trim()
  .refine(fechaValida, { error: "Ingrese una fecha válida (AAAA-MM-DD)." });

export const MENSAJE_RANGO_FECHAS = "La fecha final debe ser igual o posterior a la fecha inicial.";

// Con desde y hasta, el hasta no puede ser anterior al desde. Devuelve false si agregó el error.
export function refinarRangoFechas(datos: { desde?: string; hasta?: string }, ctx: z.RefinementCtx): boolean {
  if (!datos.desde || !datos.hasta || datos.desde <= datos.hasta) return true;
  ctx.addIssue({ code: "custom", path: ["hasta"], message: MENSAJE_RANGO_FECHAS });
  return false;
}

const esquemaConsultaIndicadores = z
  .object({
    desde: esquemaFecha.optional(),
    hasta: esquemaFecha.optional(),
    claveId: z
      .string()
      .trim()
      .regex(/^\d+$/, { error: "Seleccione una clave válida." })
      .transform(Number)
      .refine((n) => Number.isInteger(n) && n > 0 && n <= 32767, {
        error: "Seleccione una clave válida.",
      })
      .optional(),
  })
  .superRefine((datos, ctx) => {
    refinarRangoFechas(datos, ctx);
  });

export function puedeVerIndicadores(rol: UserRole): boolean {
  return rol === "jefatura";
}

export function validarConsultaIndicadores(
  entrada: Record<string, string | undefined>,
): ResultadoValidacionFiltros {
  const limpio: Record<string, string> = {};
  for (const clave of ["desde", "hasta", "claveId"] as const) {
    const valor = entrada[clave]?.trim();
    if (valor) limpio[clave] = valor;
  }

  const parsed = esquemaConsultaIndicadores.safeParse(limpio);
  if (!parsed.success) {
    const errores: ErrorFiltroIndicadores[] = parsed.error.issues.map((issue) => {
      const campo = issue.path[0];
      return {
        campo: campo === "desde" || campo === "claveId" ? campo : "hasta",
        mensaje: issue.message,
      };
    });
    return { ok: false, errores };
  }

  return { ok: true, filtros: parsed.data };
}

export type CeldaSuprimida<T> =
  | { estado: "sin_datos"; conteo: 0; valor: null }
  | { estado: "suprimido_rnf12"; conteo: null; valor: null }
  | { estado: "visible"; conteo: number; valor: T };

export function suprimirCeldaBaja<T>(
  conteo: number,
  valor: T,
  umbral = UMBRAL_CELDA_BAJA,
): CeldaSuprimida<T> {
  if (conteo <= 0) return { estado: "sin_datos", conteo: 0, valor: null };
  if (conteo < umbral) return { estado: "suprimido_rnf12", conteo: null, valor: null };
  return { estado: "visible", conteo, valor };
}

export function calcularPercentil(valores: readonly number[], percentil: number): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (ordenados.length === 0) return null;
  if (ordenados.length === 1) return ordenados[0]!;

  const posicion = (percentil / 100) * (ordenados.length - 1);
  const inferior = Math.floor(posicion);
  const superior = Math.ceil(posicion);
  if (inferior === superior) return ordenados[inferior]!;
  const fraccion = posicion - inferior;
  return ordenados[inferior]! + (ordenados[superior]! - ordenados[inferior]!) * fraccion;
}

const FORMATO_FECHA_CHILE = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function partesFechaChile(iso: string): { anio: number; mes: number; dia: number } | null {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return null;
  const partes = FORMATO_FECHA_CHILE.formatToParts(fecha);
  const valor = (tipo: string): number => Number(partes.find((p) => p.type === tipo)?.value ?? 0);
  const anio = valor("year");
  const mes = valor("month");
  const dia = valor("day");
  return anio > 0 && mes > 0 && dia > 0 ? { anio, mes, dia } : null;
}

export function mesChileDeIso(iso: string): string | null {
  const partes = partesFechaChile(iso);
  if (!partes) return null;
  return `${partes.anio}-${String(partes.mes).padStart(2, "0")}`;
}

export function contarDiasHabiles(finPeriodoIso: string, generadoEnIso: string): number {
  const [anio, mes, dia] = finPeriodoIso.split("-").map(Number);
  const finMs = Date.UTC(anio!, mes! - 1, dia!);
  const gen = partesFechaChile(generadoEnIso);
  if (Number.isNaN(finMs) || !gen) return 0;

  const genMs = Date.UTC(gen.anio, gen.mes - 1, gen.dia);
  if (genMs <= finMs) return 0;

  let habiles = 0;
  for (let cursor = finMs + 86_400_000; cursor <= genMs; cursor += 86_400_000) {
    const diaSemana = new Date(cursor).getUTCDay();
    if (diaSemana !== 0 && diaSemana !== 6) habiles += 1;
  }
  return habiles;
}
