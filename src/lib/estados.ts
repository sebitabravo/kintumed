import { REQUEST_STATES, type CareState } from "../db/enums.ts";
import { puedeCerrarAtencion, type DatosCierre } from "./fat/cierre.ts";

export type EstadoSolicitud = (typeof REQUEST_STATES)[number];

export const ACCIONES_SOLICITUD = [
  "registrar",
  "evaluar",
  "programar",
  "rechazar",
  "cama_confirmada",
  "asignar_movil",
  "hito_salida",
  "registrar_entrega",
  "cerrar",
  "suspender",
  "reprogramar",
] as const;

export type AccionSolicitud = (typeof ACCIONES_SOLICITUD)[number];

export type ContextoTransicion = {
  claveRequiereCama?: boolean;
  motivo?: string;
  completa?: boolean;
  cierre?: DatosCierre;
  solicitudOrigenId?: string;
  camaAceptada?: boolean;
};

export type ResultadoTransicion =
  | { ok: true; estadoNuevo: EstadoSolicitud }
  | { ok: false; razon: "guard_failed" | "unlisted_transition" };

type ReglaTransicion = {
  accion: AccionSolicitud;
  estadoNuevo: EstadoSolicitud;
  permite: (contexto?: ContextoTransicion) => boolean;
};

const reglaSiempre = (): boolean => true;
const tieneMotivo = (contexto?: ContextoTransicion): boolean => Boolean(contexto?.motivo?.trim());

const reglasTransicion = new Map<EstadoSolicitud | null, readonly ReglaTransicion[]>([
  [null, [{ accion: "registrar", estadoNuevo: "registrada", permite: reglaSiempre }]],
  [
    "registrada",
    [
      {
        accion: "evaluar",
        estadoNuevo: "en_gestion_cama",
        permite: (contexto) => contexto?.claveRequiereCama === true,
      },
      {
        accion: "programar",
        estadoNuevo: "programada",
        permite: (contexto) => contexto?.claveRequiereCama === false,
      },
      {
        accion: "rechazar",
        estadoNuevo: "rechazada",
        permite: tieneMotivo,
      },
    ],
  ],
  [
    "en_gestion_cama",
    [
      {
        accion: "cama_confirmada",
        estadoNuevo: "programada",
        permite: (contexto) => contexto?.camaAceptada === true,
      },
      {
        accion: "suspender",
        estadoNuevo: "suspendida",
        permite: tieneMotivo,
      },
    ],
  ],
  [
    "programada",
    [
      { accion: "asignar_movil", estadoNuevo: "despachada", permite: reglaSiempre },
      {
        accion: "suspender",
        estadoNuevo: "suspendida",
        permite: tieneMotivo,
      },
    ],
  ],
  [
    "despachada",
    [
      { accion: "hito_salida", estadoNuevo: "en_curso", permite: reglaSiempre },
      {
        accion: "suspender",
        estadoNuevo: "suspendida",
        permite: tieneMotivo,
      },
    ],
  ],
  [
    "en_curso",
    [
      { accion: "registrar_entrega", estadoNuevo: "entregada", permite: reglaSiempre },
      {
        accion: "suspender",
        estadoNuevo: "suspendida",
        permite: tieneMotivo,
      },
    ],
  ],
  [
    "entregada",
    [
      {
        accion: "cerrar",
        estadoNuevo: "cerrada",
        permite: (contexto) =>
          contexto?.cierre ? puedeCerrarAtencion(contexto.cierre) : contexto?.completa === true,
      },
    ],
  ],
  [
    "suspendida",
    [
      {
        accion: "reprogramar",
        estadoNuevo: "registrada",
        // Reprogramar crea una solicitud nueva en registrada, vinculada a su origen; la original queda suspendida.
        permite: (contexto) => Boolean(contexto?.solicitudOrigenId?.trim()),
      },
    ],
  ],
]);

export function transicionar(
  estadoActual: EstadoSolicitud | null,
  accion: AccionSolicitud,
  contexto?: ContextoTransicion,
): ResultadoTransicion {
  const regla = reglasTransicion.get(estadoActual)?.find((item) => item.accion === accion);

  if (!regla) return { ok: false, razon: "unlisted_transition" };
  if (!regla.permite(contexto)) return { ok: false, razon: "guard_failed" };

  return { ok: true, estadoNuevo: regla.estadoNuevo };
}

export function accionesPermitidas(estadoActual: EstadoSolicitud | null): AccionSolicitud[] {
  return (reglasTransicion.get(estadoActual) ?? []).map(({ accion }) => accion);
}

export type HitoOrdenado = { codigo: string; orden: number };
export type ResultadoTransicionHito =
  | { ok: true; estadoNuevo: CareState; accionSolicitud: AccionSolicitud | null }
  | { ok: false; razon: "estado_invalido" | "hito_duplicado" | "hito_fuera_de_orden" };

export function transicionarHito(
  estadoAtencion: CareState,
  hitosRegistrados: readonly HitoOrdenado[],
  hito: HitoOrdenado,
  solicitudSuspendida = false,
): ResultadoTransicionHito {
  if (estadoAtencion === "cerrada") return { ok: false, razon: "estado_invalido" };
  if (hitosRegistrados.some(({ codigo }) => codigo === hito.codigo)) {
    return { ok: false, razon: "hito_duplicado" };
  }

  if (solicitudSuspendida) {
    if (
      !["despachada", "en_curso"].includes(estadoAtencion)
    ) {
      return { ok: false, razon: "estado_invalido" };
    }
    const hayRegreso = hitosRegistrados.some(({ codigo }) => codigo === "regreso");
    const hayEnBase = hitosRegistrados.some(({ codigo }) => codigo === "en_base");
    const hayDisponible = hitosRegistrados.some(({ codigo }) => codigo === "disponible");
    if (
      (hito.codigo === "regreso" && (hayRegreso || hayEnBase || hayDisponible)) ||
      (hito.codigo === "en_base" && !hayRegreso) ||
      (hito.codigo === "disponible" && (!hayRegreso || !hayEnBase))
    ) {
      return { ok: false, razon: "hito_fuera_de_orden" };
    }
    if (!["regreso", "en_base", "disponible"].includes(hito.codigo)) {
      return { ok: false, razon: "estado_invalido" };
    }
    const ultimoOrdenRegreso = hitosRegistrados
      .filter(({ codigo }) => ["regreso", "en_base", "disponible"].includes(codigo))
      .reduce((max, { orden }) => Math.max(max, orden), 6);
    if (hito.orden !== ultimoOrdenRegreso + 1) return { ok: false, razon: "hito_fuera_de_orden" };
    return {
      ok: true,
      estadoNuevo: hito.codigo === "disponible" ? "cerrada" : estadoAtencion,
      accionSolicitud: null,
    };
  }

  const ultimoOrden = hitosRegistrados.reduce((max, { orden }) => Math.max(max, orden), 0);
  if (hito.orden !== ultimoOrden + 1) return { ok: false, razon: "hito_fuera_de_orden" };

  const accionSolicitud: AccionSolicitud | null =
    hito.codigo === "salida" && estadoAtencion === "despachada" ? "hito_salida"
      : hito.codigo === "entrega" && estadoAtencion === "en_curso" ? "registrar_entrega" : null;
  if (accionSolicitud) {
    const resultado = transicionar(estadoAtencion, accionSolicitud);
    if (resultado.ok && (resultado.estadoNuevo === "en_curso" || resultado.estadoNuevo === "entregada")) {
      return { ok: true, estadoNuevo: resultado.estadoNuevo, accionSolicitud };
    }
    return { ok: false, razon: "estado_invalido" };
  }
  return { ok: true, estadoNuevo: estadoAtencion, accionSolicitud: null };
}
