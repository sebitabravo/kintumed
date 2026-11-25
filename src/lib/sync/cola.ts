import { z } from "zod";
import { MAX_LOTE_SYNC } from "./constantes";

// CU-22, flujo alternativo 2a (Informe 2): espera exponencial de 5 s, 15 s, 45 s… hasta 5 min.
export const ESPERA_BASE_MS = 5_000;
export const FACTOR_ESPERA = 3;
export const ESPERA_MAXIMA_MS = 300_000;

export type EstadoEventoCola = "pendiente" | "en_revision";
export type ResultadoEvento = "aceptado" | "duplicado" | "en_revision";
export type ErrorColaCodigo = "dato_invalido";
export type ErrorSincronizacion =
  | "sin_red"
  | "sesion_vencida"
  | "error"
  | "sin_almacen"
  | "error_almacen"
  | "cuenta_cambiada";

export interface Divergencia {
  usuarioId: string;
  agregado: string;
  agregadoId: string;
  tipo: string;
  ocurridoEn: string;
  datos: Record<string, unknown>;
  recibidoEn: number;
}

export interface EventoCola {
  id: string;
  usuarioId: string;
  agregado: string;
  agregadoId: string;
  tipo: string;
  ocurridoEn: string;
  datos: Record<string, unknown>;
  estado: EstadoEventoCola;
  intentos: number;
  proximoIntentoEn: number;
  creadoEn: number;
  revision: number;
  divergencias?: Divergencia[];
  grupoLocal?: { id: string; orden: number };
}

export interface EntradaEventoCola {
  agregado: string;
  agregadoId: string;
  tipo: string;
  datos?: Record<string, unknown>;
}

export interface OpcionesCrearEvento {
  usuarioId: string;
  versionManifiesto?: string;
  ahoraMs?: number;
  generarUuid?: () => string;
}

export interface EstadoIndicadorCola {
  pendientes: number;
  enRevision: number;
  sincronizando: boolean;
  error?: ErrorSincronizacion;
}

const esquemaEntradaEvento = z
  .object({
    agregado: z.string().regex(/^[a-z_]{1,20}$/),
    agregadoId: z.uuid(),
    tipo: z.string().regex(/^[a-z_]{1,40}$/),
    datos: z.record(z.string(), z.json()).optional(),
  })
  .strict();

export class ErrorCola extends Error {
  readonly codigo: ErrorColaCodigo;

  constructor(codigo: ErrorColaCodigo) {
    super(codigo);
    this.name = "ErrorCola";
    this.codigo = codigo;
  }
}

export function crearEventoCola(
  entrada: EntradaEventoCola,
  opciones: OpcionesCrearEvento,
): EventoCola {
  const validado = esquemaEntradaEvento.safeParse(entrada);
  if (!validado.success) throw new ErrorCola("dato_invalido");

  if (!opciones?.usuarioId || !z.uuid().safeParse(opciones.usuarioId).success) {
    throw new ErrorCola("dato_invalido");
  }

  const ahoraMs = opciones.ahoraMs ?? Date.now();
  const fecha = new Date(ahoraMs);
  if (!Number.isFinite(ahoraMs) || Number.isNaN(fecha.getTime())) {
    throw new ErrorCola("dato_invalido");
  }

  const id = (opciones.generarUuid ?? (() => globalThis.crypto.randomUUID()))();
  if (!z.uuid().safeParse(id).success) throw new ErrorCola("dato_invalido");

  const datos = validado.data;
  return {
    id,
    usuarioId: opciones.usuarioId,
    agregado: datos.agregado,
    agregadoId: datos.agregadoId,
    tipo: datos.tipo,
    ocurridoEn: fecha.toISOString(),
    datos: datos.datos ?? {},
    estado: "pendiente",
    intentos: 0,
    proximoIntentoEn: ahoraMs,
    creadoEn: ahoraMs,
    revision: 0,
  };
}

// Compara datos sin depender del orden de las claves: el mismo contenido debe ser un replay, no una divergencia.
function serializarEstable(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(serializarEstable).join(",")}]`;
  if (valor && typeof valor === "object") {
    const objeto = valor as Record<string, unknown>;
    const claves = Object.keys(objeto).sort();
    return `{${claves
      .map((clave) => `${JSON.stringify(clave)}:${serializarEstable(objeto[clave])}`)
      .join(",")}}`;
  }
  return JSON.stringify(valor) ?? "null";
}

export function mismoContenido(a: EventoCola, b: EventoCola): boolean {
  return (
    a.usuarioId === b.usuarioId &&
    a.agregado === b.agregado &&
    a.agregadoId === b.agregadoId &&
    a.tipo === b.tipo &&
    a.ocurridoEn === b.ocurridoEn &&
    serializarEstable(a.datos) === serializarEstable(b.datos)
  );
}

export interface ResultadoEncolar {
  resultado: "agregado" | "replay" | "revision";
  evento: EventoCola;
}

export function resolverEncolado(
  existentes: readonly EventoCola[] | EventoCola | undefined,
  nuevo: EventoCola,
  ahoraMs: number = Date.now(),
): ResultadoEncolar {
  let existente: EventoCola | undefined;
  if (Array.isArray(existentes)) {
    existente = existentes.find((evento) => evento.id === nuevo.id);
  } else if (existentes && "id" in existentes && existentes.id === nuevo.id) {
    existente = existentes;
  }

  if (!existente) {
    return {
      resultado: "agregado",
      evento: { ...nuevo, revision: 0 },
    };
  }

  if (mismoContenido(existente, nuevo)) {
    return {
      resultado: "replay",
      evento: existente,
    };
  }

  const nuevaDivergencia: Divergencia = {
    usuarioId: nuevo.usuarioId,
    agregado: nuevo.agregado,
    agregadoId: nuevo.agregadoId,
    tipo: nuevo.tipo,
    ocurridoEn: nuevo.ocurridoEn,
    datos: nuevo.datos,
    recibidoEn: ahoraMs,
  };

  return {
    resultado: "revision",
    evento: {
      ...existente,
      estado: "en_revision",
      revision: existente.revision + 1,
      divergencias: [...(existente.divergencias ?? []), nuevaDivergencia],
    },
  };
}

export function esperaReintentoMs(intentos: number): number {
  const factor = FACTOR_ESPERA ** Math.max(0, intentos - 1);
  return Math.min(ESPERA_BASE_MS * factor, ESPERA_MAXIMA_MS);
}

export function programarFallo(evento: EventoCola, ahoraMs: number): EventoCola {
  const intentos = evento.intentos + 1;
  return {
    ...evento,
    intentos,
    proximoIntentoEn: ahoraMs + esperaReintentoMs(intentos),
  };
}

export type AccionLiquidacion =
  | { accion: "omitir"; motivo: "ausente" | "cambio" }
  | { accion: "eliminar" }
  | { accion: "guardar"; evento: EventoCola };

export function resolverLiquidacion(
  actual: EventoCola | undefined,
  enviado: EventoCola,
  resultado: ResultadoEvento | undefined,
  ahoraMs: number = Date.now(),
): AccionLiquidacion {
  if (!actual) {
    return { accion: "omitir", motivo: "ausente" };
  }
  if (actual.revision !== enviado.revision) {
    return { accion: "omitir", motivo: "cambio" };
  }
  if (resultado === "aceptado" || resultado === "duplicado") {
    return { accion: "eliminar" };
  }
  if (resultado === "en_revision") {
    return {
      accion: "guardar",
      evento: {
        ...actual,
        estado: "en_revision",
        revision: actual.revision + 1,
      },
    };
  }
  return {
    accion: "guardar",
    evento: {
      ...programarFallo(actual, ahoraMs),
      revision: actual.revision + 1,
    },
  };
}

export type AccionReintento =
  | { accion: "omitir"; motivo: "ausente" | "cambio" }
  | { accion: "guardar"; evento: EventoCola };

export function resolverReintento(
  actual: EventoCola | undefined,
  enviado: EventoCola,
  ahoraMs: number = Date.now(),
): AccionReintento {
  if (!actual) {
    return { accion: "omitir", motivo: "ausente" };
  }
  if (actual.revision !== enviado.revision) {
    return { accion: "omitir", motivo: "cambio" };
  }
  return {
    accion: "guardar",
    evento: {
      ...programarFallo(actual, ahoraMs),
      revision: actual.revision + 1,
    },
  };
}

export interface OpcionesSeleccion {
  max?: number;
  inmediato?: boolean;
}

const claveAgregado = (evento: EventoCola): string => `${evento.agregado}/${evento.agregadoId}`;

function ordenDeOcurrencia(a: EventoCola, b: EventoCola): number {
  return (
    Date.parse(a.ocurridoEn) - Date.parse(b.ocurridoEn) || a.creadoEn - b.creadoEn ||
    (a.grupoLocal?.id ?? a.id).localeCompare(b.grupoLocal?.id ?? b.id) ||
    (a.grupoLocal?.orden ?? 0) - (b.grupoLocal?.orden ?? 0)
  );
}

// Un evento que espera su reintento frena a los posteriores de la misma atención: el servidor exige los hitos en
// orden (D-74) y adelantar uno lo mandaría a revisión sin salida. Las demás atenciones siguen (CU-22, D-103).
export function seleccionarLote(
  eventos: readonly EventoCola[],
  ahoraMs: number,
  opciones: OpcionesSeleccion = {},
): EventoCola[] {
  const max = opciones.max ?? MAX_LOTE_SYNC;
  const bloqueadas = new Set<string>();
  const lote: EventoCola[] = [];

  for (const evento of eventos.filter((item) => item.estado === "pendiente").sort(ordenDeOcurrencia)) {
    const clave = claveAgregado(evento);
    if (bloqueadas.has(clave)) continue;
    if (opciones.inmediato !== true && evento.proximoIntentoEn > ahoraMs) {
      bloqueadas.add(clave);
      continue;
    }
    if (lote.length >= max) break;
    lote.push(evento);
  }
  return lote;
}

// Próximo instante en que algo puede salir: el de la cabeza de cada atención. Un evento vencido que está detrás de
// otro en espera no cuenta, o el temporizador giraría en vacío.
export function proximoDespertar(eventos: readonly EventoCola[]): number | null {
  const cabezas = new Map<string, number>();
  for (const evento of eventos.filter((item) => item.estado === "pendiente").sort(ordenDeOcurrencia)) {
    const clave = claveAgregado(evento);
    if (!cabezas.has(clave)) cabezas.set(clave, evento.proximoIntentoEn);
  }
  return cabezas.size === 0 ? null : Math.min(...cabezas.values());
}

export interface ResultadoAplicado {
  eliminar: string[];
  guardar: EventoCola[];
}

export function aplicarResultados(
  eventos: readonly EventoCola[],
  resultados: readonly { id: string; estado: ResultadoEvento }[],
): ResultadoAplicado {
  const porId = new Map(resultados.map((resultado) => [resultado.id, resultado.estado]));
  const eliminar: string[] = [];
  const guardar: EventoCola[] = [];

  for (const evento of eventos) {
    const estado = porId.get(evento.id);
    if (estado === "aceptado" || estado === "duplicado") eliminar.push(evento.id);
    else if (estado === "en_revision") {
      guardar.push({ ...evento, estado: "en_revision" });
    }
  }

  return { eliminar, guardar };
}

export function contarCola(eventos: readonly EventoCola[]): {
  pendientes: number;
  enRevision: number;
} {
  let pendientes = 0;
  let enRevision = 0;
  for (const evento of eventos) {
    if (evento.estado === "pendiente") pendientes += 1;
    else if (evento.estado === "en_revision") enRevision += 1;
  }
  return { pendientes, enRevision };
}

