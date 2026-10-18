import { REQUEST_STATES } from "../db/enums.ts";

// Clave de evaluación de cama indicada en la figura 17 del Informe 2.
export const CLAVE_EVALUACION_CAMA = 4;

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
  clave?: number;
  motivo?: string;
  completa?: boolean;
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
        permite: (contexto) => contexto?.clave === CLAVE_EVALUACION_CAMA,
      },
      {
        accion: "programar",
        estadoNuevo: "programada",
        permite: (contexto) =>
          contexto?.clave !== undefined && contexto.clave !== CLAVE_EVALUACION_CAMA,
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
        permite: (contexto) => contexto?.completa === true,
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
