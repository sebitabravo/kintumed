// Bounded value sets for the schema. Single source for Zod schemas later.
// Values stay in Spanish: they are domain terms persisted verbatim, not UI copy.

export const REQUEST_STATES = [
  "registrada",
  "en_gestion_cama",
  "programada",
  "despachada",
  "en_curso",
  "entregada",
  "cerrada",
  "rechazada",
  "suspendida",
] as const;
export type RequestState = (typeof REQUEST_STATES)[number];

export const CARE_STATES = ["despachada", "en_curso", "entregada", "cerrada"] as const;
export type CareState = (typeof CARE_STATES)[number];

export const USER_ROLES = [
  "operadora",
  "gestor_cama",
  "tripulacion",
  "jefatura",
  "admin",
  "auditor",
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const VEHICLE_TYPES = ["ATS", "BAS", "AVA"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const MILESTONE_TYPES = [
  "despacho",
  "salida",
  "recepcion",
  "transporte",
  "llegada",
  "entrega",
  "regreso",
  "en_base",
  "disponible",
] as const;
export type MilestoneType = (typeof MILESTONE_TYPES)[number];

export const CREW_DUTIES = ["tango", "charly", "otro"] as const;
export type CrewDuty = (typeof CREW_DUTIES)[number];

export const ATTEMPT_RESULTS = ["aceptada", "rechazada", "sin_respuesta"] as const;
export type AttemptResult = (typeof ATTEMPT_RESULTS)[number];

export const MOVIL_STATES = ["disponible", "despachado", "en_ruta", "fuera_servicio"] as const;
export type MovilState = (typeof MOVIL_STATES)[number];

export const CLAVE_TYPES = ["destino", "resultado"] as const;
export type ClaveType = (typeof CLAVE_TYPES)[number];
