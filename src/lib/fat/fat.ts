import { z } from "zod";
import type { UserRole } from "../../db/enums.ts";

export const esquemaRegistroHito = z.object({
  id: z.uuid(),
  tipoHito: z.string().min(1).max(15).regex(/^[a-z_]{1,15}$/),
  ocurridoEn: z.iso.datetime(),
}).strict();

export const esquemaChecklist = z.object({
  tipo: z.enum(["preparacion", "documento"]),
  itemId: z.number().int().min(1).max(32767),
  marcado: z.boolean(),
}).strict();

export type EntradaRegistroHito = z.infer<typeof esquemaRegistroHito>;
export type EntradaChecklist = z.infer<typeof esquemaChecklist>;

export function puedeRegistrarHito(rol: UserRole): boolean {
  return rol === "tripulacion";
}

const ERRORES_NO_ENCONTRADO = new Set([
  "atencion_no_encontrada", "tipo_hito_no_encontrado", "item_no_encontrado",
]);
const ERRORES_CONFLICTO = new Set([
  "estado_invalido", "hito_duplicado", "hito_fuera_de_orden", "hito_hora_incoherente", "checklist_sin_cambio",
]);

export function traducirErrorFat(
  error: { code?: string; message?: string },
  operacion: "hito" | "checklist",
): { status: number; codigo: string } {
  const mensaje = error.message ?? "";
  if (error.code === "42501") return { status: 403, codigo: "rol_no_autorizado" };
  if (error.code === "22P02") return { status: 422, codigo: "dato_invalido" };
  if (error.code === "P0002" && ERRORES_NO_ENCONTRADO.has(mensaje)) return { status: 404, codigo: mensaje };
  if (error.code === "P0001") {
    if (ERRORES_CONFLICTO.has(mensaje)) return { status: 409, codigo: mensaje };
    if (mensaje === "item_no_vigente" || mensaje === "hora_fuera_de_rango") return { status: 422, codigo: mensaje };
  }
  if (error.code === "23505") {
    return { status: 409, codigo: operacion === "hito" ? "hito_duplicado" : "checklist_sin_cambio" };
  }
  return { status: 500, codigo: "error_interno" };
}
