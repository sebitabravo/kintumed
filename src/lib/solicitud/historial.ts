// Historial de una solicitud (KIN-012, RF-16/CU-10): dominio puro. Ordena los eventos, los traduce
// a lenguaje de interfaz y reconstruye el estado sin exponer `datos` ni texto libre. No
// conoce Astro, Supabase ni el navegador (D-03); la base sigue siendo la autoridad de RLS.

import { REQUEST_STATES, type UserRole } from "../../db/enums.ts";
import type { EstadoSolicitud } from "../estados.ts";
import { ETIQUETA_ESTADO_SOLICITUD } from "./presentacion.ts";

export type EventoHistorial = {
  id: string;
  agregado: string;
  tipo: string;
  estadoAnterior: string | null;
  estadoNuevo: string | null;
  datos: Record<string, unknown> | null;
  actorId: string | null;
  origen: string;
  ocurridoEn: string;
  recibidoEn: string;
};

// El `id` del evento no sale de la capa de presentación: se usa para ordenar y desempatar.
export type EntradaHistorial = {
  ocurridoEn: string;
  recibidoEn: string;
  actor: string;
  hito: string;
  resultado: string;
  detalle: string | null;
};

export type CatalogosHistorial = {
  recintos: ReadonlyMap<number, string>;
  motivosRechazo: ReadonlyMap<number, string>;
  motivosSuspension?: ReadonlyMap<number, string>;
};

const ROLES_HISTORIAL: readonly UserRole[] = [
  "operadora",
  "gestor_cama",
  "jefatura",
  "admin",
  "auditor",
];

export function puedeVerHistorial(rol: UserRole): boolean {
  return ROLES_HISTORIAL.includes(rol);
}

export function esEstadoSolicitud(valor: string): valor is EstadoSolicitud {
  return (REQUEST_STATES as readonly string[]).includes(valor);
}

const ETIQUETA_HITO: Record<string, string> = {
  registrar: "Registro de la solicitud",
  suspension_solicitada: "Suspensión solicitada por la tripulación",
  evaluar: "Evaluación de la solicitud",
  programar: "Programación del traslado",
  rechazar: "Rechazo de la solicitud",
  cama_confirmada: "Cama confirmada",
  intento_cama: "Intento de cama",
  suspender: "Suspensión de la solicitud",
  reprogramar: "Reprogramación de la solicitud",
  asignar_movil: "Asignación de móvil",
  hito_salida: "Salida del móvil",
  registrar_entrega: "Registro de entrega",
  cerrar: "Cierre de la solicitud",
  hito_despacho: "Despacho del móvil",
  hito_recepcion: "Recepción en el origen",
  hito_transporte: "En traslado",
  hito_llegada: "Llegada al destino",
  hito_entrega: "Entrega del paciente",
  hito_regreso: "Regreso a la base",
  hito_en_base: "Móvil en base",
  hito_disponible: "Móvil disponible",
  control_signos: "Control de signos",
  incidente: "Incidente en ruta",
  entrega: "Entrega y receptor",
  liberar_movil: "Liberación del móvil",
  cerrar_atencion: "Cierre de la atención",
  fijar_programacion: "Fecha de programación fijada",
};

// Resultado propio de los eventos de la atención: su `estado_nuevo` no es el de la solicitud (D-23, D-106).
const RESULTADO_EVENTO_ATENCION: Record<string, string> = {
  control_signos: "Registrado",
  incidente: "Registrado",
  entrega: "Registrada",
  liberar_movil: "Móvil liberado",
  cerrar_atencion: "Atención cerrada",
};

// Eventos de una misma transacción comparten ambas marcas: el hito va antes que la liberación del móvil y el cierre.
const ORDEN_CAUSAL: Record<string, number> = { liberar_movil: 1, cerrar_atencion: 2 };
const ordenCausal = (tipo: string): number => ORDEN_CAUSAL[tipo] ?? 0;

const RESULTADOS_INTENTO: Record<string, string> = {
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  sin_respuesta: "Sin respuesta",
};

// Partes explícitas: `dateStyle: "short"` en es-CL usa año de dos dígitos y la interfaz pide cuatro.
const FORMATO_FECHA_HORA = new Intl.DateTimeFormat("es-CL", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Santiago",
});

export function formatearFechaHora(valor: string): string {
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? "Fecha no disponible" : FORMATO_FECHA_HORA.format(fecha);
}

function leerTexto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() !== "" ? valor : null;
}

function leerEntero(valor: unknown): number | null {
  return typeof valor === "number" && Number.isInteger(valor) ? valor : null;
}

function compararInstantes(a: string, b: string): number {
  const aMs = Date.parse(a);
  const bMs = Date.parse(b);
  if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) return aMs - bMs;
  return a.localeCompare(b);
}

// Criterios: `ocurrido_en`, `recibido_en`, el orden causal de los eventos de una misma transacción y por último
// `id`, para que el orden sea determinista aunque dos eventos compartan ambas marcas.
export function ordenarEventos(eventos: readonly EventoHistorial[]): EventoHistorial[] {
  return [...eventos].sort(
    (a, b) =>
      compararInstantes(a.ocurridoEn, b.ocurridoEn) ||
      compararInstantes(a.recibidoEn, b.recibidoEn) ||
      ordenCausal(a.tipo) - ordenCausal(b.tipo) ||
      a.id.localeCompare(b.id),
  );
}

function resultadoDe(evento: EventoHistorial): string {
  const propio = RESULTADO_EVENTO_ATENCION[evento.tipo];
  if (propio) return propio;
  if (evento.estadoNuevo && esEstadoSolicitud(evento.estadoNuevo)) {
    return ETIQUETA_ESTADO_SOLICITUD[evento.estadoNuevo];
  }
  if (evento.tipo.startsWith("hito_")) return "Hito registrado";
  if (evento.tipo === "intento_cama") {
    const resultado = leerTexto(evento.datos?.resultado);
    return (resultado && RESULTADOS_INTENTO[resultado]) ?? "Resultado no disponible";
  }
  return "Evento registrado";
}

const ES_ENTERO_POSITIVO = /^\d+$/;

// Resuelve el motivo de suspensión contra el catálogo cuando el evento histórico guardó un ID numérico
// (p. ej. "9002" en la semilla KIN-006) o solo `motivo_suspension_id`, evitando exponer IDs crudos en UI.
export function resolverMotivoSuspension(
  datos: Record<string, unknown> | null | undefined,
  motivosSuspension?: ReadonlyMap<number, string>,
): string | null {
  if (!datos) return null;
  const idExplicito = leerEntero(datos.motivo_suspension_id);
  if (idExplicito !== null) {
    const nombre = motivosSuspension?.get(idExplicito);
    if (nombre) return nombre;
  }
  const texto = leerTexto(datos.motivo)?.trim() ?? null;
  if (texto) {
    if (ES_ENTERO_POSITIVO.test(texto)) {
      return motivosSuspension?.get(Number(texto)) ?? "Motivo no disponible";
    }
    return texto;
  }
  return idExplicito !== null ? "Motivo no disponible" : null;
}

function detalleDe(evento: EventoHistorial, catalogos: CatalogosHistorial): string | null {
  const datos = evento.datos;

  switch (evento.tipo) {
    case "intento_cama": {
      const recintoId = leerEntero(datos?.recinto_id);
      const recinto = recintoId === null ? null : catalogos.recintos.get(recintoId);
      return recinto ? `Recinto: ${recinto}` : null;
    }
    case "rechazar": {
      const motivoId = leerEntero(datos?.motivo_rechazo_id);
      const motivo = motivoId === null ? null : catalogos.motivosRechazo.get(motivoId);
      return motivo ? `Motivo: ${motivo}` : null;
    }
    case "programar": {
      const programadaPara = leerTexto(datos?.programada_para);
      return programadaPara ? `Programada para ${formatearFechaHora(programadaPara)}` : null;
    }
    case "evaluar":
      return "Derivada a gestión de cama";
    case "suspender": {
      const motivo = resolverMotivoSuspension(datos, catalogos.motivosSuspension);
      return motivo ? `Motivo: ${motivo}` : null;
    }
    default:
      return null;
  }
}

export function reconstruirHistorial(
  eventos: readonly EventoHistorial[],
  catalogos: CatalogosHistorial,
): EntradaHistorial[] {
  return ordenarEventos(eventos).map((evento) => ({
    ocurridoEn: evento.ocurridoEn,
    recibidoEn: evento.recibidoEn,
    actor: evento.actorId === null || evento.actorId.trim() === "" ? "—" : evento.actorId,
    hito: evento.tipo === "hito_salida" && evento.agregado === "solicitud_traslado"
      ? "Inicio del traslado"
      : ETIQUETA_HITO[evento.tipo] ?? "Evento registrado",
    resultado: resultadoDe(evento),
    detalle: detalleDe(evento, catalogos),
  }));
}

export function reconstruirEstado(
  eventos: readonly EventoHistorial[],
): EstadoSolicitud | null {
  let estado: EstadoSolicitud | null = null;
  for (const evento of ordenarEventos(eventos)) {
    // Solo los eventos de la solicitud dicen su estado: los de la atención (hitos de regreso, cierre) guardan el
    // de la atención, que en la ruta suspendida no es el de la solicitud (D-23, D-93).
    if (evento.agregado !== "solicitud_traslado") continue;
    if (evento.estadoNuevo && esEstadoSolicitud(evento.estadoNuevo)) {
      estado = evento.estadoNuevo;
    }
  }
  return estado;
}
