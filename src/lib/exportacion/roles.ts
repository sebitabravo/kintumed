import type { UserRole } from "@/db/enums";

export function puedeGenerarExportacion(rol: UserRole): boolean {
  return rol === "jefatura";
}

export function puedeAccederExportacion(rol: UserRole): boolean {
  return rol === "jefatura" || rol === "admin" || rol === "auditor";
}