// Bandeja de solicitudes (KIN-011, CU-08): dominio puro. No conoce Astro, Supabase ni el navegador
// (D-03). La página, la API y la isla comparten estas reglas; la base sigue siendo la autoridad de RLS.
import { z } from "zod";
import { REQUEST_STATES, VEHICLE_TYPES, type UserRole } from "../../db/enums.ts";
import type { AccionSolicitud, EstadoSolicitud } from "../estados.ts";

export const PROPIETARIOS_BANDEJA = ["operadora", "gestor_cama", "tripulacion"] as const;
export type PropietarioBandeja = (typeof PROPIETARIOS_BANDEJA)[number];
export const ESTADOS_TERMINALES = ["cerrada", "rechazada"] as const satisfies readonly EstadoSolicitud[];

export const FILTRO_TODAS = "todas" as const;
export type FiltroPropietario = PropietarioBandeja | typeof FILTRO_TODAS;
export type TipoMovilBandeja = (typeof VEHICLE_TYPES)[number];

export const TAMANO_PAGINA = 20;
export const INTERVALO_RESPALDO_MS = 30_000;

export type SuspensionPendiente = { id: string; folio: number };

export type FilaBandeja = {
  id: string;
  folio: number;
  pacienteCodigo: string;
  clave: string;
  destino: string;
  recibidaEn: string;
  estado: EstadoSolicitud;
  // Metadato de `clave_traslado`, no un id fijo: D-52 prohíbe asumir que la clave 4 es la única con cama.
  claveRequiereCama: boolean;
  // Incidente que impide continuar sin suspensión decidida (evento suspension_solicitada, CU-19).
  suspensionPendiente: boolean;
};

export function tiempoTranscurrido(recibidaEn: string, ahora: Date): string {
  const recibidaEnMs = Date.parse(recibidaEn);
  if (!Number.isFinite(recibidaEnMs)) return "Fecha no disponible";

  const minutosTotales = Math.floor(Math.max(0, ahora.getTime() - recibidaEnMs) / 60_000);
  if (minutosTotales === 0) return "Menos de 1 min";
  if (minutosTotales < 60) return `${minutosTotales} min`;

  const horasTotales = Math.floor(minutosTotales / 60);
  if (horasTotales < 24) {
    const minutos = minutosTotales % 60;
    return minutos === 0 ? `${horasTotales} h` : `${horasTotales} h ${minutos} min`;
  }

  const dias = Math.floor(horasTotales / 24);
  const horas = horasTotales % 24;
  return horas === 0 ? `${dias} d` : `${dias} d ${horas} h`;
}

export type FiltrosBandeja = {
  q: string;
  estado?: EstadoSolicitud;
  claveId?: number;
  tipoMovil?: TipoMovilBandeja;
  propietario: FiltroPropietario;
  desde?: string;
  hasta?: string;
  pagina: number;
};

const ROLES_BANDEJA: readonly UserRole[] = ["operadora", "gestor_cama", "jefatura", "admin", "auditor"];

export function puedeVerBandeja(rol: UserRole): boolean {
  return ROLES_BANDEJA.includes(rol);
}

const PROPIETARIO_POR_ESTADO: Record<EstadoSolicitud, PropietarioBandeja | null> = {
  registrada: "operadora",
  en_gestion_cama: "gestor_cama",
  programada: "operadora",
  despachada: "tripulacion",
  en_curso: "tripulacion",
  entregada: "tripulacion",
  suspendida: "operadora",
  cerrada: null,
  rechazada: null,
};

export function propietarioActual(estado: EstadoSolicitud): PropietarioBandeja | null {
  return PROPIETARIO_POR_ESTADO[estado];
}

export function resumenCambios(
  anteriores: readonly FilaBandeja[],
  nuevas: readonly FilaBandeja[],
): number {
  const anterioresPorId = new Map(anteriores.map((fila) => [fila.id, fila]));
  return nuevas.filter((fila) => {
    const anterior = anterioresPorId.get(fila.id);
    return (
      !anterior ||
      anterior.estado !== fila.estado ||
      propietarioActual(anterior.estado) !== propietarioActual(fila.estado) ||
      anterior.suspensionPendiente !== fila.suspensionPendiente
    );
  }).length;
}

export const ETIQUETA_PROPIETARIO: Record<PropietarioBandeja, string> = {
  operadora: "Operadora",
  gestor_cama: "Gestión de cama",
  tripulacion: "Tripulación",
};

export function etiquetaPropietario(propietario: PropietarioBandeja | null): string {
  return propietario ? ETIQUETA_PROPIETARIO[propietario] : "Sin propietario";
}

export type ProximaAccionBandeja = {
  accion: AccionSolicitud | null;
  etiqueta: string;
};

const ETIQUETA_SUSPENSION_POR_INCIDENTE = "Suspender: incidente impide continuar";
export const ESTADOS_CON_SUSPENSION_POR_INCIDENTE: readonly EstadoSolicitud[] = ["despachada", "en_curso"];

// El incidente solo pide la suspensión: la decide la operadora por CU-09 y la solicitud no cambia sola.
export function suspensionPorIncidenteAplica(estado: EstadoSolicitud): boolean {
  return ESTADOS_CON_SUSPENSION_POR_INCIDENTE.includes(estado);
}

// Solo la operadora ejecuta la suspensión (CU-09): para los demás roles la fila no ofrece esa acción.
export function suspensionPendienteVisible(
  fila: Pick<FilaBandeja, "suspensionPendiente">,
  rol: UserRole,
): boolean {
  return rol === "operadora" && fila.suspensionPendiente;
}

export function textoAvisoSuspensionPorIncidente(tipoIncidente: string): string {
  return `Un incidente en ruta impide continuar el traslado (${tipoIncidente}). ` +
    "Si no puede continuar, suspenda el traslado.";
}

export function textoSuspensionesPendientes(cantidad: number): string {
  const traslados = cantidad === 1 ? "traslado" : "traslados";
  return `${cantidad} ${traslados} en ruta con un incidente que impide continuar`;
}

// La próxima acción se deriva del estado y del metadato requiere_cama de la clave. No se fija un id
// de catálogo: la clave 4 sólo es un ejemplo histórico (D-52).
export function proximaAccionBandeja(
  estado: EstadoSolicitud,
  claveRequiereCama: boolean,
  suspensionPendiente = false,
): ProximaAccionBandeja | null {
  if (suspensionPendiente && suspensionPorIncidenteAplica(estado)) {
    return { accion: "suspender", etiqueta: ETIQUETA_SUSPENSION_POR_INCIDENTE };
  }
  switch (estado) {
    case "registrada":
      return claveRequiereCama
        ? { accion: "evaluar", etiqueta: "Evaluar factibilidad" }
        : { accion: "programar", etiqueta: "Programar traslado" };
    case "en_gestion_cama":
      // El intento de cama no es una transición directa de estados.ts; la etiqueta sí es el paso real.
      return { accion: null, etiqueta: "Gestionar cama" };
    case "programada":
      return { accion: "asignar_movil", etiqueta: "Asignar móvil" };
    case "despachada":
      return { accion: "hito_salida", etiqueta: "Registrar salida" };
    case "en_curso":
      return { accion: "registrar_entrega", etiqueta: "Registrar entrega" };
    case "entregada":
      // CU-21: el actor del cierre es la tripulación; la consola solo lo muestra.
      return { accion: "cerrar", etiqueta: "Cierre por la tripulación" };
    case "suspendida":
      return { accion: "reprogramar", etiqueta: "Reprogramar traslado" };
    case "cerrada":
    case "rechazada":
      return null;
  }
}

export type GrupoEstado = "pendiente" | "activo" | "finalizado" | "alerta";

export const GRUPO_ESTADO: Record<EstadoSolicitud, GrupoEstado> = {
  registrada: "pendiente",
  en_gestion_cama: "pendiente",
  programada: "activo",
  despachada: "activo",
  en_curso: "activo",
  entregada: "finalizado",
  cerrada: "finalizado",
  suspendida: "alerta",
  rechazada: "alerta",
};

// Se deriva de PROPIETARIO_POR_ESTADO: el filtro y la etiqueta de propietario no pueden divergir (KIN-025, CU-21).
const ESTADOS_POR_PROPIETARIO: Record<PropietarioBandeja, EstadoSolicitud[]> = {
  operadora: [],
  gestor_cama: [],
  tripulacion: [],
};
for (const estado of Object.keys(PROPIETARIO_POR_ESTADO) as EstadoSolicitud[]) {
  const propietario = PROPIETARIO_POR_ESTADO[estado];
  if (propietario) ESTADOS_POR_PROPIETARIO[propietario].push(estado);
}

export function estadosDePropietario(
  propietario: FiltroPropietario,
): readonly EstadoSolicitud[] | undefined {
  return propietario === FILTRO_TODAS ? undefined : ESTADOS_POR_PROPIETARIO[propietario];
}

export type OpcionPropietario = {
  valor: FiltroPropietario;
  etiqueta: string;
};

const OPCIONES: Record<PropietarioBandeja, OpcionPropietario> = {
  operadora: { valor: "operadora", etiqueta: "Operadora" },
  gestor_cama: { valor: "gestor_cama", etiqueta: "Gestión de cama" },
  tripulacion: { valor: "tripulacion", etiqueta: "Tripulación" },
};
const OPCION_TODAS: OpcionPropietario = { valor: FILTRO_TODAS, etiqueta: "Todos" };

export function opcionesPropietario(rol: UserRole): OpcionPropietario[] {
  switch (rol) {
    case "operadora":
      return [OPCIONES.operadora, OPCIONES.gestor_cama, OPCIONES.tripulacion, OPCION_TODAS];
    case "gestor_cama":
      return [OPCIONES.gestor_cama, OPCION_TODAS];
    case "jefatura":
    case "admin":
    case "auditor":
      return [OPCION_TODAS, OPCIONES.operadora, OPCIONES.gestor_cama, OPCIONES.tripulacion];
    case "tripulacion":
      return [];
  }
}

export function propietarioPorDefecto(rol: UserRole): FiltroPropietario {
  if (rol === "operadora") return "operadora";
  if (rol === "gestor_cama") return "gestor_cama";
  return FILTRO_TODAS;
}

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

export function paginasBandeja(total: number): number {
  return Math.max(1, Math.ceil(total / TAMANO_PAGINA));
}

export function rangoBandeja(pagina: number): { desde: number; hasta: number } {
  const desde = (pagina - 1) * TAMANO_PAGINA;
  return { desde, hasta: desde + TAMANO_PAGINA - 1 };
}

export function consultaSinPagina(parametros: URLSearchParams): string {
  const copia = new URLSearchParams();
  for (const [campo, valor] of parametros) {
    if (campo !== "pagina" && valor.trim() !== "") copia.set(campo, valor);
  }
  return copia.toString();
}
