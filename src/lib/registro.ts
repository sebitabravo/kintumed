import { AsyncLocalStorage } from "node:async_hooks";

// Registro estructurado JSON con correlación automática de idPeticion vía AsyncLocalStorage (Node 22).
// Redacta claves potencialmente sensibles antes de serializar para evitar fuga de secretos o PII en logs.

export interface ContextoPeticion {
  idPeticion: string;
  ruta?: string;
  metodo?: string;
}

export type NivelRegistro = "info" | "warn" | "error";

const almacenamientoPeticion = new AsyncLocalStorage<ContextoPeticion>();
const PATRON_ID_ENTRANTE = /^[a-zA-Z0-9._-]{4,64}$/;
const CLAVE_SENSIBLE = /(password|passwd|clave|token|secret|cookie|authorization|apikey|email|correo|rut)/i;

export function sanitizarIdPeticionEntrante(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const limpio = valor.trim();
  return PATRON_ID_ENTRANTE.test(limpio) ? limpio : null;
}

export function conContextoPeticion<T>(contexto: ContextoPeticion, fn: () => T): T {
  return almacenamientoPeticion.run(contexto, fn);
}

export function obtenerContextoPeticion(): ContextoPeticion | undefined {
  return almacenamientoPeticion.getStore();
}

export function obtenerIdPeticionActual(): string | undefined {
  return almacenamientoPeticion.getStore()?.idPeticion;
}

const MAX_PROFUNDIDAD_REDACCION = 6;

function redactarValor(valor: unknown, profundidad: number): unknown {
  if (valor instanceof Error) return valor.name;
  if (valor === null || typeof valor !== "object") return valor;
  if (profundidad >= MAX_PROFUNDIDAD_REDACCION) return "[PROFUNDIDAD_LIMITE]";
  if (Array.isArray(valor)) return valor.map((item) => redactarValor(item, profundidad + 1));
  return redactarCampos(valor as Record<string, unknown>, profundidad + 1);
}

export function redactarCampos(campos: Record<string, unknown>, profundidad = 0): Record<string, unknown> {
  const resultado: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(campos)) {
    if (CLAVE_SENSIBLE.test(clave)) {
      resultado[clave] = "[REDACTADO]";
    } else if (valor !== undefined) {
      resultado[clave] = redactarValor(valor, profundidad);
    }
  }
  return resultado;
}

export function formatearEventoJson(
  nivel: NivelRegistro,
  evento: string,
  campos: Record<string, unknown> = {},
  ahora: Date = new Date(),
): string {
  const contexto = almacenamientoPeticion.getStore();
  const carga = {
    ts: ahora.toISOString(),
    nivel,
    evento,
    ...(contexto?.idPeticion ? { idPeticion: contexto.idPeticion } : {}),
    ...(contexto?.metodo ? { metodo: contexto.metodo } : {}),
    ...(contexto?.ruta ? { ruta: contexto.ruta } : {}),
    ...redactarCampos(campos),
  };
  return JSON.stringify(carga);
}

export function registrarEvento(
  nivel: NivelRegistro,
  evento: string,
  campos: Record<string, unknown> = {},
): void {
  const linea = formatearEventoJson(nivel, evento, campos);
  if (nivel === "error") console.error(linea);
  else if (nivel === "warn") console.warn(linea);
  else console.info(linea);
}

export function registrarPeticionHttp(datos: {
  estado: number;
  duracionMs: number;
  ruta: string;
  metodo: string;
}): void {
  const logHttp =
    (typeof import.meta !== "undefined" && import.meta.env?.LOG_HTTP) ||
    (typeof process !== "undefined" && process.env?.LOG_HTTP) ||
    "";
  if (logHttp !== "1") return;
  const nivel: NivelRegistro = datos.estado >= 500 ? "error" : datos.estado >= 400 ? "warn" : "info";
  registrarEvento(nivel, "http_request", {
    estado: datos.estado,
    duracionMs: Math.round(datos.duracionMs * 100) / 100,
    ruta: datos.ruta,
    metodo: datos.metodo,
  });
}
