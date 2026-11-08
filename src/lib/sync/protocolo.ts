import { z } from "zod";
import type { CareState, UserRole } from "../../db/enums.ts";
import {
  transicionarHito,
  type HitoOrdenado,
  type ResultadoTransicionHito,
} from "../estados.ts";
import { mismoContenido, type EventoCola, type ResultadoEvento } from "./cola.ts";
import { MAX_LOTE_SYNC } from "./constantes.ts";

const CLAVES_DATOS_HITO = new Set(["tipoHito", "tipo_hito"]);
const CLAVES_DATOS_CHECKLIST = new Set(["tipo", "itemId", "item_id"]);

export const esquemaEventoSync = z
  .object({
    id: z.uuid(),
    usuarioId: z.uuid(),
    agregado: z.string().regex(/^[a-z_]{1,20}$/),
    agregadoId: z.uuid(),
    tipo: z.string().regex(/^[a-z_]{1,40}$/),
    ocurridoEn: z.iso.datetime(),
    datos: z.record(z.string(), z.json()),
  })
  .strict()
  .superRefine((evento, ctx) => {
    const permitidas = evento.tipo.startsWith("hito_")
      ? CLAVES_DATOS_HITO
      : evento.tipo === "checklist_marcado" || evento.tipo === "checklist_desmarcado"
        ? CLAVES_DATOS_CHECKLIST
        : null;
    if (!permitidas) return;
    for (const clave of Object.keys(evento.datos)) {
      if (!permitidas.has(clave)) {
        ctx.addIssue({
          code: "custom",
          path: ["datos", clave],
          message: "clave_no_permitida",
        });
      }
    }
  });

export const esquemaLoteSync = z
  .object({
    eventos: z.array(esquemaEventoSync).min(1).max(MAX_LOTE_SYNC),
  })
  .strict();

export const esquemaRespuestaSync = z
  .object({
    resultados: z
      .array(
        z
          .object({
            id: z.uuid(),
            estado: z.enum(["aceptado", "duplicado", "en_revision"]),
          })
          .strict(),
      )
      .max(MAX_LOTE_SYNC),
  })
  .strict();

export type EventoSync = z.infer<typeof esquemaEventoSync>;
export type LoteSync = z.infer<typeof esquemaLoteSync>;

export type OperacionEventoSync =
  | { clase: "hito"; codigoHito: string }
  | {
      clase: "checklist";
      marcado: boolean;
      tipoChecklist: "preparacion" | "documento";
      itemId: number;
    };

export type ResultadoValidacionPayload =
  | { ok: true; operacion: OperacionEventoSync }
  | { ok: false; codigo: "dato_invalido" };

export type ResultadoEntradaSync =
  | { ok: true; eventos: EventoSync[] }
  | {
      ok: false;
      status: 400 | 403 | 422;
      codigo: "datos_invalidos" | "rol_no_autorizado" | "usuario_no_coincide" | "dato_invalido";
    };

export function puedeSincronizar(rol: UserRole): boolean {
  return rol === "tripulacion";
}

export function verificarPropietarioLote(
  eventos: readonly EventoSync[],
  usuarioId: string,
): boolean {
  return eventos.every((evento) => evento.usuarioId === usuarioId);
}

const REGEX_CODIGO_HITO = /^[a-z_]{1,15}$/;

export function validarPayloadEventoSync(evento: EventoSync): ResultadoValidacionPayload {
  if (evento.agregado !== "atencion") {
    return { ok: false, codigo: "dato_invalido" };
  }

  if (evento.tipo.startsWith("hito_")) {
    const codigoHito = evento.tipo.slice(5);
    if (!REGEX_CODIGO_HITO.test(codigoHito)) {
      return { ok: false, codigo: "dato_invalido" };
    }
    const { tipoHito, tipo_hito: tipoHitoSnake } = evento.datos;
    if (
      (tipoHito !== undefined && tipoHito !== codigoHito) ||
      (tipoHitoSnake !== undefined && tipoHitoSnake !== codigoHito)
    ) {
      return { ok: false, codigo: "dato_invalido" };
    }
    return { ok: true, operacion: { clase: "hito", codigoHito } };
  }

  if (evento.tipo === "checklist_marcado" || evento.tipo === "checklist_desmarcado") {
    const tipoChecklist = evento.datos.tipo;
    const { itemId, item_id: itemIdSnake } = evento.datos;
    if (itemId !== undefined && itemIdSnake !== undefined && itemId !== itemIdSnake) {
      return { ok: false, codigo: "dato_invalido" };
    }
    const itemBruto = itemId ?? itemIdSnake;
    if (
      (tipoChecklist !== "preparacion" && tipoChecklist !== "documento") ||
      typeof itemBruto !== "number" ||
      !Number.isInteger(itemBruto) ||
      itemBruto < 1 ||
      itemBruto > 32767
    ) {
      return { ok: false, codigo: "dato_invalido" };
    }
    return {
      ok: true,
      operacion: {
        clase: "checklist",
        marcado: evento.tipo === "checklist_marcado",
        tipoChecklist,
        itemId: itemBruto,
      },
    };
  }

  return { ok: false, codigo: "dato_invalido" };
}

export function evaluarEntradaSync(
  entrada: unknown,
  usuario: { id: string; rol: UserRole },
): ResultadoEntradaSync {
  if (!puedeSincronizar(usuario.rol)) {
    return { ok: false, status: 403, codigo: "rol_no_autorizado" };
  }

  const validado = esquemaLoteSync.safeParse(entrada);
  if (!validado.success) {
    return { ok: false, status: 400, codigo: "datos_invalidos" };
  }

  const { eventos } = validado.data;
  if (!verificarPropietarioLote(eventos, usuario.id)) {
    return { ok: false, status: 403, codigo: "usuario_no_coincide" };
  }

  for (const evento of eventos) {
    const payload = validarPayloadEventoSync(evento);
    if (!payload.ok) {
      return { ok: false, status: 422, codigo: payload.codigo };
    }
  }

  return { ok: true, eventos };
}

function comoEventoComparable(evento: EventoSync): EventoCola {
  return {
    ...evento,
    estado: "pendiente",
    intentos: 0,
    proximoIntentoEn: 0,
    creadoEn: 0,
    revision: 0,
  };
}

export function clasificarReenvioEvento(
  existente: EventoSync,
  entrante: EventoSync,
): Extract<ResultadoEvento, "duplicado" | "en_revision"> {
  return mismoContenido(comoEventoComparable(existente), comoEventoComparable(entrante))
    ? "duplicado"
    : "en_revision";
}

export function evaluarHitoSync(
  estadoAtencion: CareState,
  hitosRegistrados: readonly HitoOrdenado[],
  hito: HitoOrdenado,
  solicitudSuspendida = false,
): ResultadoTransicionHito {
  return transicionarHito(estadoAtencion, hitosRegistrados, hito, solicitudSuspendida);
}

const ERRORES_NO_ENCONTRADO = new Set([
  "atencion_no_encontrada",
  "tipo_hito_no_encontrado",
  "item_no_encontrado",
]);

const ERRORES_CONFLICTO = new Set([
  "estado_invalido",
  "hito_duplicado",
  "hito_fuera_de_orden",
  "checklist_sin_cambio",
]);

const ERRORES_DATO = new Set(["item_no_vigente", "dato_invalido", "lote_invalido"]);

export function traducirErrorSync(error: {
  code?: string;
  message?: string;
}): { status: number; codigo: string } {
  const mensaje = error.message ?? "";
  if (error.code === "42501") {
    return {
      status: 403,
      codigo: mensaje === "usuario_no_coincide" ? "usuario_no_coincide" : "rol_no_autorizado",
    };
  }
  if (error.code === "22P02") return { status: 422, codigo: "dato_invalido" };
  if (error.code === "P0002" && ERRORES_NO_ENCONTRADO.has(mensaje)) {
    return { status: 404, codigo: mensaje };
  }
  if (error.code === "P0001") {
    if (ERRORES_CONFLICTO.has(mensaje)) return { status: 409, codigo: mensaje };
    if (ERRORES_DATO.has(mensaje)) return { status: 422, codigo: mensaje };
  }
  if (error.code === "23505" && mensaje === "hito_duplicado") {
    return { status: 409, codigo: "hito_duplicado" };
  }
  if (error.code === "23503" && mensaje === "tipo_hito_no_encontrado") {
    return { status: 404, codigo: "tipo_hito_no_encontrado" };
  }
  return { status: 500, codigo: "error_interno" };
}
