import { z } from "zod";

export const ESQUEMA_COLA = 1;
export const ESPERA_BASE_MS = 2_000;
export const ESPERA_MAXIMA_MS = 60_000;

export type EstadoEventoCola = "pendiente" | "en_revision";
export type ResultadoEvento = "aceptado" | "duplicado" | "en_revision";
export type ErrorColaCodigo = "dato_invalido";
export type ErrorSincronizacion = "sin_red" | "sesion_vencida" | "error" | "sin_almacen";

export interface EventoCola {
  id: string;
  agregado: string;
  agregadoId: string;
  tipo: string;
  ocurridoEn: string;
  datos: Record<string, unknown>;
  estado: EstadoEventoCola;
  intentos: number;
  proximoIntentoEn: number;
  creadoEn: number;
  versionManifiesto: string;
  esquema: number;
}

export interface EntradaEventoCola {
  agregado: string;
  agregadoId: string;
  tipo: string;
  datos?: Record<string, unknown>;
}

export interface OpcionesCrearEvento {
  versionManifiesto: string;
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
    datos: z.record(z.string(), z.unknown()).optional(),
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
    agregado: datos.agregado,
    agregadoId: datos.agregadoId,
    tipo: datos.tipo,
    ocurridoEn: fecha.toISOString(),
    datos: datos.datos ?? {},
    estado: "pendiente",
    intentos: 0,
    proximoIntentoEn: ahoraMs,
    creadoEn: ahoraMs,
    versionManifiesto: opciones.versionManifiesto,
    esquema: ESQUEMA_COLA,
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
    a.agregado === b.agregado &&
    a.agregadoId === b.agregadoId &&
    a.tipo === b.tipo &&
    a.ocurridoEn === b.ocurridoEn &&
    serializarEstable(a.datos) === serializarEstable(b.datos)
  );
}

export interface ResultadoEncolar {
  eventos: EventoCola[];
  resultado: "agregado" | "replay" | "revision";
}

export function encolarEvento(
  eventos: readonly EventoCola[],
  nuevo: EventoCola,
): ResultadoEncolar {
  const existente = eventos.find((evento) => evento.id === nuevo.id);
  if (!existente) return { eventos: [...eventos, nuevo], resultado: "agregado" };
  if (mismoContenido(existente, nuevo)) return { eventos: [...eventos], resultado: "replay" };
  return {
    eventos: eventos.map((evento) =>
      evento.id === existente.id ? { ...evento, estado: "en_revision" } : evento,
    ),
    resultado: "revision",
  };
}

export function esperaReintentoMs(intentos: number): number {
  const factor = 2 ** Math.max(0, intentos - 1);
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

export interface OpcionesSeleccion {
  max?: number;
  inmediato?: boolean;
}

export function seleccionarLote(
  eventos: readonly EventoCola[],
  ahoraMs: number,
  opciones: OpcionesSeleccion = {},
): EventoCola[] {
  const max = opciones.max ?? 50;
  return eventos
    .filter(
      (evento) =>
        evento.estado === "pendiente" &&
        (opciones.inmediato === true || evento.proximoIntentoEn <= ahoraMs),
    )
    .sort(
      (a, b) =>
        Date.parse(a.ocurridoEn) - Date.parse(b.ocurridoEn) ||
        a.creadoEn - b.creadoEn ||
        a.id.localeCompare(b.id),
    )
    .slice(0, max);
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

const plural = (cantidad: number, singular: string, pluralTexto: string): string =>
  `${cantidad} ${cantidad === 1 ? singular : pluralTexto}`;

export function textoContador({
  pendientes,
  enRevision,
}: {
  pendientes: number;
  enRevision: number;
}): string {
  const partes: string[] = [];
  if (pendientes > 0) {
    partes.push(plural(pendientes, "evento pendiente de sincronizar", "eventos pendientes de sincronizar"));
  }
  if (enRevision > 0) {
    partes.push(
      pendientes > 0
        ? `${enRevision} en revisión`
        : plural(enRevision, "evento en revisión", "eventos en revisión"),
    );
  }
  return partes.length ? `${partes.join(" y ")}.` : "Sin eventos pendientes de sincronizar.";
}

export function textoEstado(estado: EstadoIndicadorCola): string | null {
  if (estado.error === "sin_almacen") {
    return "No se pudo abrir la cola local; los eventos no se pueden guardar en este dispositivo.";
  }
  if (estado.error === "sesion_vencida") {
    return "La sesión venció. Vuelva a ingresar para sincronizar.";
  }
  if (estado.sincronizando) return "Sincronizando eventos pendientes.";
  if (estado.error === "sin_red") return "Sin conexión: se reintentará al recuperar la red.";
  if (estado.error === "error") {
    return "No se pudieron sincronizar los eventos. Se reintentará automáticamente.";
  }
  return null;
}
