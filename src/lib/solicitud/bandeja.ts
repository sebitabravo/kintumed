// Bandeja de solicitudes (KIN-011, CU-08): dominio puro. No conoce Astro, Supabase ni el navegador
// (D-03). La página, la API y la isla comparten estas reglas; la base sigue siendo la autoridad de RLS.
import { z } from "zod";
import { REQUEST_STATES, VEHICLE_TYPES, type UserRole } from "../../db/enums.ts";
import {
  FILTRO_TODAS,
  opcionesPropietario,
  propietarioPorDefecto,
  type FiltrosBandeja,
} from "./bandeja-vista.ts";

export * from "./bandeja-vista.ts";

export type BusquedaBandeja =
  | { tipo: "ninguna" }
  | { tipo: "folio"; folio: number }
  | { tipo: "paciente"; codigo: string };

const FORMATO_FOLIO = /^\d{1,10}$/;
const FORMATO_PACIENTE = /^PAC-\d{1,8}$/i;
const FOLIO_MAXIMO = 2_147_483_647;

// Solo se aceptan códigos. Cualquier texto libre, nombre o RUN/RUT se rechaza antes de llegar a la base.
export function interpretarBusqueda(texto: string): BusquedaBandeja | null {
  const valor = texto.trim();
  if (!valor) return { tipo: "ninguna" };
  if (FORMATO_FOLIO.test(valor)) {
    const folio = Number(valor);
    return folio >= 1 && folio <= FOLIO_MAXIMO ? { tipo: "folio", folio } : null;
  }
  if (FORMATO_PACIENTE.test(valor)) return { tipo: "paciente", codigo: valor.toUpperCase() };
  return null;
}

export const MENSAJES_ERROR_BANDEJA = {
  q: "Busque por folio o código sintético (PAC-0000). No se busca por nombre ni RUT.",
  fecha_invalida: "Indique una fecha válida (AAAA-MM-DD).",
  fecha_hasta_anterior: "La fecha hasta debe ser igual o posterior a la fecha desde.",
  clave_invalida: "Seleccione una clave válida.",
  tipo_movil_invalido: "Seleccione un tipo de móvil válido (ATS, BAS o AVA).",
  estado_invalido: "Seleccione un estado válido.",
  propietario_invalido: "Seleccione un propietario válido para su rol.",
  pagina_invalida: "La página debe ser un número entero positivo.",
  error_interno: "No se pudo cargar la bandeja. Intente nuevamente.",
} as const;

export type CampoBandeja =
  | "q"
  | "estado"
  | "clave"
  | "tipoMovil"
  | "propietario"
  | "desde"
  | "hasta"
  | "pagina";

export type ErrorBandeja = {
  campo: CampoBandeja;
  mensaje: string;
};

export type ResultadoConsultaBandeja =
  | { ok: true; filtros: FiltrosBandeja }
  | { ok: false; errores: ErrorBandeja[] };

function esFechaCalendario(valor: string): boolean {
  const [ano, mes, dia] = valor.split("-").map(Number);
  if (!ano || !mes || !dia) return false;
  const fecha = new Date(Date.UTC(ano, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === ano && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia
  );
}

const FECHA_CALENDARIO = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(esFechaCalendario);

const FILTROS_PROPIETARIO = ["operadora", "gestor_cama", "tripulacion", FILTRO_TODAS] as const;

const ESQUEMA_CONSULTA = z
  .object({
    q: z.string().trim().max(12).optional().default(""),
    estado: z.enum(REQUEST_STATES).optional(),
    clave: z.coerce.number().int().min(1).max(32_767).optional(),
    tipoMovil: z.enum(VEHICLE_TYPES).optional(),
    propietario: z.enum(FILTROS_PROPIETARIO).optional(),
    desde: FECHA_CALENDARIO.optional(),
    hasta: FECHA_CALENDARIO.optional(),
    pagina: z.coerce.number().int().min(1).max(10_000).optional().default(1),
  })
  .refine((datos) => !datos.desde || !datos.hasta || datos.desde <= datos.hasta, {
    path: ["hasta"],
    message: "fecha_hasta_anterior",
  });

function mensajeErrorBandeja(campo: CampoBandeja, mensaje: string): string {
  switch (campo) {
    case "q":
      return MENSAJES_ERROR_BANDEJA.q;
    case "estado":
      return MENSAJES_ERROR_BANDEJA.estado_invalido;
    case "clave":
      return MENSAJES_ERROR_BANDEJA.clave_invalida;
    case "tipoMovil":
      return MENSAJES_ERROR_BANDEJA.tipo_movil_invalido;
    case "propietario":
      return MENSAJES_ERROR_BANDEJA.propietario_invalido;
    case "desde":
      return MENSAJES_ERROR_BANDEJA.fecha_invalida;
    case "hasta":
      return mensaje === "fecha_hasta_anterior"
        ? MENSAJES_ERROR_BANDEJA.fecha_hasta_anterior
        : MENSAJES_ERROR_BANDEJA.fecha_invalida;
    case "pagina":
      return MENSAJES_ERROR_BANDEJA.pagina_invalida;
  }
}

export function validarConsultaBandeja(
  parametros: Record<string, string | undefined>,
  rol: UserRole,
): ResultadoConsultaBandeja {
  const presentes = Object.fromEntries(
    Object.entries(parametros).filter(([, valor]) => typeof valor === "string" && valor.trim() !== ""),
  );
  const resultado = ESQUEMA_CONSULTA.safeParse(presentes);
  if (!resultado.success) {
    const errores: ErrorBandeja[] = [];
    for (const issue of resultado.error.issues) {
      const campo = (issue.path[0] ?? "pagina") as CampoBandeja;
      if (errores.some((error) => error.campo === campo)) continue;
      errores.push({ campo, mensaje: mensajeErrorBandeja(campo, issue.message) });
    }
    return { ok: false, errores };
  }

  const datos = resultado.data;
  if (interpretarBusqueda(datos.q) === null) {
    return { ok: false, errores: [{ campo: "q", mensaje: MENSAJES_ERROR_BANDEJA.q }] };
  }

  const propietario = datos.propietario ?? propietarioPorDefecto(rol);
  if (!opcionesPropietario(rol).some((opcion) => opcion.valor === propietario)) {
    return {
      ok: false,
      errores: [{ campo: "propietario", mensaje: MENSAJES_ERROR_BANDEJA.propietario_invalido }],
    };
  }

  return {
    ok: true,
    filtros: {
      q: datos.q,
      propietario,
      pagina: datos.pagina,
      ...(datos.estado ? { estado: datos.estado } : {}),
      ...(datos.clave !== undefined ? { claveId: datos.clave } : {}),
      ...(datos.tipoMovil ? { tipoMovil: datos.tipoMovil } : {}),
      ...(datos.desde ? { desde: datos.desde } : {}),
      ...(datos.hasta ? { hasta: datos.hasta } : {}),
    },
  };
}

function desfaseMinutos(instante: Date): number {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instante);
  const valor = (tipo: string): number =>
    Number(partes.find((parte) => parte.type === tipo)?.value ?? 0);
  const comoUtc = Date.UTC(
    valor("year"),
    valor("month") - 1,
    valor("day"),
    valor("hour"),
    valor("minute"),
    valor("second"),
  );
  return (comoUtc - instante.getTime()) / 60_000;
}

function fechaChileDeMs(ms: number): string {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));
  const valor = (tipo: string): string => partes.find((parte) => parte.type === tipo)?.value ?? "";
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

// El filtro de fechas se interpreta en el día calendario de Chile, no en UTC.
export function inicioDiaChile(fecha: string): string {
  const [ano, mes, dia] = fecha.split("-").map(Number) as [number, number, number];
  const medianocheUtc = Date.UTC(ano, mes - 1, dia);
  let instante = medianocheUtc - desfaseMinutos(new Date(medianocheUtc)) * 60_000;
  instante = medianocheUtc - desfaseMinutos(new Date(instante)) * 60_000;
  // En la transición a horario de verano (00:00 → 01:00 CLST), la segunda pasada retrocede a 23:00 del día previo.
  for (let paso = 0; paso < 3 && fechaChileDeMs(instante) < fecha; paso += 1) {
    instante += 3_600_000;
  }
  return new Date(instante).toISOString();
}

export function finDiaChile(fecha: string): string {
  const [ano, mes, dia] = fecha.split("-").map(Number) as [number, number, number];
  const siguiente = new Date(Date.UTC(ano, mes - 1, dia + 1));
  const siguienteFecha = [
    siguiente.getUTCFullYear(),
    String(siguiente.getUTCMonth() + 1).padStart(2, "0"),
    String(siguiente.getUTCDate()).padStart(2, "0"),
  ].join("-");
  return inicioDiaChile(siguienteFecha);
}
