import { z } from "zod";
import type { UserRole } from "../../db/enums.ts";
import { esquemaControlSignos, type ControlSignos } from "../fat/signos.ts";
import { esquemaIncidenteSync, type IncidenteSync } from "../fat/incidente.ts";
import { esquemaEntregaSync, type EntregaSync } from "../fat/entrega.ts";
import { MAX_LOTE_SYNC } from "./constantes.ts";

const CLAVES_DATOS_HITO = new Set(["tipoHito", "tipo_hito"]);
const CLAVES_DATOS_CHECKLIST = new Set(["tipo", "itemId", "item_id"]);
const CLAVES_DATOS_CONTROL = new Set(Object.keys(esquemaControlSignos.shape));
const CLAVES_DATOS_INCIDENTE = new Set(Object.keys(esquemaIncidenteSync.shape));
const CLAVES_DATOS_ENTREGA = new Set(Object.keys(esquemaEntregaSync.shape));
// El cierre no lleva datos: la base calcula la completitud (KIN-025, D-106).
const CLAVES_DATOS_CIERRE = new Set<string>();

export const esquemaEventoSync = z
  .object({
    id: z.uuid(),
    usuarioId: z.uuid(),
    dispositivoId: z.uuid().optional(),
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
        : evento.tipo === "control_signos"
          ? CLAVES_DATOS_CONTROL
          : evento.tipo === "incidente"
            ? CLAVES_DATOS_INCIDENTE
            : evento.tipo === "entrega"
              ? CLAVES_DATOS_ENTREGA
              : evento.tipo === "cerrar_atencion"
                ? CLAVES_DATOS_CIERRE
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
    }
  | { clase: "control"; datos: ControlSignos }
  | { clase: "incidente"; datos: IncidenteSync }
  | { clase: "entrega"; datos: EntregaSync }
  | { clase: "cerrar_atencion" };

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

  if (evento.tipo === "control_signos") {
    const validado = esquemaControlSignos.safeParse(evento.datos);
    if (!validado.success) return { ok: false, codigo: "dato_invalido" };
    return { ok: true, operacion: { clase: "control", datos: validado.data } };
  }

  if (evento.tipo === "incidente") {
    const validado = esquemaIncidenteSync.safeParse(evento.datos);
    if (!validado.success) return { ok: false, codigo: "dato_invalido" };
    return { ok: true, operacion: { clase: "incidente", datos: validado.data } };
  }

  if (evento.tipo === "entrega") {
    const validado = esquemaEntregaSync.safeParse(evento.datos);
    if (!validado.success) return { ok: false, codigo: "dato_invalido" };
    return { ok: true, operacion: { clase: "entrega", datos: validado.data } };
  }

  if (evento.tipo === "cerrar_atencion") {
    if (Object.keys(evento.datos).length > 0) return { ok: false, codigo: "dato_invalido" };
    return { ok: true, operacion: { clase: "cerrar_atencion" } };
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

  const eventosValidados: EventoSync[] = [];
  for (const evento of eventos) {
    const payload = validarPayloadEventoSync(evento);
    if (!payload.ok) {
      return { ok: false, status: 422, codigo: payload.codigo };
    }
    // La RPC recibe los datos normalizados del esquema (sin espacios sobrantes ni claves opcionales vacías).
    if (payload.operacion.clase === "incidente") {
      eventosValidados.push({ ...evento, datos: payload.operacion.datos });
    } else if (payload.operacion.clase === "entrega") {
      const { observacion, ...resto } = payload.operacion.datos;
      eventosValidados.push({
        ...evento,
        datos: observacion ? { ...resto, observacion } : resto,
      });
    } else {
      eventosValidados.push(evento);
    }
  }

  return { ok: true, eventos: eventosValidados };
}

const ERRORES_NO_ENCONTRADO = new Set([
  "atencion_no_encontrada",
  "tipo_hito_no_encontrado",
  "tipo_incidente_no_encontrado",
  "recinto_no_encontrado",
  "item_no_encontrado",
]);

const ERRORES_CONFLICTO = new Set([
  "estado_invalido",
  "hito_duplicado",
  "hito_fuera_de_orden",
  "hito_hora_incoherente",
  "checklist_sin_cambio",
  "entrega_duplicada",
  "cierre_incompleto",
]);

const ERRORES_DATO = new Set([
  "item_no_vigente",
  "catalogo_inactivo",
  "dato_invalido",
  "lote_invalido",
  "hora_fuera_de_rango",
]);

export function traducirErrorSync(error: {
  code?: string;
  message?: string;
}): { status: number; codigo: string } {
  const mensaje = error.message ?? "";
  if (error.code === "42501") {
    const codigo =
      mensaje === "usuario_no_coincide" || mensaje === "dispositivo_ajeno"
        ? mensaje
        : "rol_no_autorizado";
    return { status: 403, codigo };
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
