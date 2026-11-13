// Despacho atómico (CU-07, KIN-014): dominio puro. La RPC `despachar_solicitud` (00035) decide la
// exclusividad del móvil y escribe atención, tripulación, hito y eventos en una transacción. Aquí
// viven solo el contrato de entrada y la traducción de errores a HTTP (D-03).

import { z } from "zod";
import type { UserRole } from "../../db/enums.ts";

export const FUNCIONES_TRIPULACION = ["tango", "charly", "otro"] as const;

export const esquemaDespacho = z
  .object({
    solicitudId: z.uuid(),
    movilId: z.number().int().min(1).max(32767),
    tripulacion: z
      .array(
        z
          .object({
            usuarioId: z.uuid(),
            funcion: z.enum(FUNCIONES_TRIPULACION),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

export type EntradaDespacho = z.infer<typeof esquemaDespacho>;

// Respuestas de lectura que consume la consola: se validan en el borde, no se castean.
export const esquemaRespuestaMoviles = z.object({
  moviles: z.array(
    z.object({
      movilId: z.number().int(),
      numero: z.string(),
      tipoCodigo: z.string(),
      baseCodigo: z.string(),
      baseNombre: z.string(),
    }),
  ),
});

export const esquemaRespuestaTripulantes = z.object({
  tripulantes: z.array(
    z.object({ usuarioId: z.uuid(), nombre: z.string(), cargo: z.string().nullable() }),
  ),
});

// CU-07 paso 2: el listado de móviles compatibles se pide por solicitud, desde la query string.
export const esquemaListadoMoviles = z.object({ solicitudId: z.uuid() }).strict();

/** CU-07: solo la operadora de turno (rol despacho) asigna móviles. */
export function puedeDespachar(rol: UserRole): boolean {
  return rol === "operadora";
}

const ERRORES_P0002 = new Set(["solicitud_no_encontrada", "movil_no_encontrado"]);
const ERRORES_CONFLICTO = new Set(["estado_invalido", "movil_no_disponible"]);
const ERRORES_DATO = new Set([
  "programacion_requerida",
  "movil_no_vigente",
  "base_no_vigente",
  "tipo_movil_insuficiente",
  "tipo_movil_desconocido",
  "tripulacion_requerida",
  "tripulante_duplicado",
  "tripulante_invalido",
  "dotacion_insuficiente",
]);
const ERRORES_CONFIGURACION = new Set(["dotacion_no_configurada", "hito_despacho_no_configurado"]);

export function traducirErrorDespacho(error: { code?: string; message?: string }): {
  status: number;
  codigo: string;
} {
  const mensaje = error.message ?? "";
  if (error.code === "42501") return { status: 403, codigo: "rol_no_autorizado" };
  if (error.code === "22P02") return { status: 422, codigo: "dato_invalido" };
  if (error.code === "P0002" && ERRORES_P0002.has(mensaje)) {
    return { status: 404, codigo: mensaje };
  }
  if (error.code === "P0001") {
    if (ERRORES_CONFLICTO.has(mensaje)) return { status: 409, codigo: mensaje };
    if (ERRORES_CONFIGURACION.has(mensaje)) return { status: 500, codigo: "error_interno" };
    return { status: 422, codigo: ERRORES_DATO.has(mensaje) ? mensaje : "dato_invalido" };
  }
  return { status: 500, codigo: "error_interno" };
}
