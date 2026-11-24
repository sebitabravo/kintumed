import type { User } from "@supabase/supabase-js";
import { USER_ROLES, type UserRole } from "@/db/enums";

export { USER_ROLES, type UserRole };

// Política de cierre con eventos sin conexión, implementada en KIN-044 (#50): el cierre de sesión avisa con el
// conteo de la cola (`src/components/pwa/sync/AvisoCierreSesion.tsx`) y exige una confirmación explícita.
export const AVISO_CIERRE_SESION =
  "Si este dispositivo tiene registros sin sincronizar, cerrar sesión puede impedir enviarlos. " +
  "Confirme solo si no tiene registros pendientes.";

export interface SesionUsuario {
  id: string;
  email: string | null;
  rol: UserRole;
  user: User;
}

/**
 * Type guard que valida si un valor corresponde a uno de los roles reconocidos por el sistema.
 */
export function validarRolUsuario(rol: unknown): rol is UserRole {
  if (typeof rol !== "string") {
    return false;
  }
  return (USER_ROLES as readonly string[]).includes(rol);
}

/**
 * Extrae y valida el rol a partir de una instancia de User de Supabase.
 * La fuente exclusiva y no editable por el cliente es `app_metadata` (controlado por el servidor).
 * NUNCA se utiliza `user_metadata` como respaldo.
 * Si no hay un rol válido en `app_metadata`, retorna `null`.
 */
export function obtenerRolDesdeUsuario(
  user: User | null | undefined,
): UserRole | null {
  if (!user) {
    return null;
  }

  const appRole = user.app_metadata?.role;
  if (validarRolUsuario(appRole)) {
    return appRole;
  }

  return null;
}

/**
 * Construye una estructura SesionUsuario tipada y normalizada.
 */
export function crearSesionUsuario(
  user: User,
  rol: UserRole,
): SesionUsuario {
  return {
    id: user.id,
    email: user.email ?? null,
    rol,
    user,
  };
}
