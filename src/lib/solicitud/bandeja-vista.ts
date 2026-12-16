// Helpers de presentación y agrupación de bandeja sin Zod para islas livianas (D-03).
import type { UserRole, VEHICLE_TYPES } from "../../db/enums.ts";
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

// Etiquetas de los nueve estados de la solicitud; en la interfaz nunca se muestra el nombre técnico.
export const ETIQUETA_ESTADO_SOLICITUD: Record<EstadoSolicitud, string> = {
  registrada: "Registrada",
  en_gestion_cama: "En gestión de cama",
  programada: "Programada",
  despachada: "Despachada",
  en_curso: "En curso",
  entregada: "Entregada",
  cerrada: "Cerrada",
  rechazada: "Rechazada",
  suspendida: "Suspendida",
};

export function etiquetaEstadoSolicitud(estado: string): string {
  return ETIQUETA_ESTADO_SOLICITUD[estado as EstadoSolicitud] ?? "Estado no disponible";
}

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
