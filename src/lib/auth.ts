import type { User } from "@supabase/supabase-js";
import { USER_ROLES, type UserRole } from "@/db/enums";

export { USER_ROLES, type UserRole };

// Salvaguarda de #9 mientras KIN-044 (#50) no decida la cola sin conexión: el cierre de sesión avisa y exige
// una confirmación explícita.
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
 * Extrae y valida el rol de usuario a partir de los claims del token JWT.
 * Por motivos de seguridad, la fuente exclusiva y no editable por el cliente es `app_metadata`
 * (controlado por el servidor). NUNCA se utiliza `user_metadata` para prevenir escaladas de privilegios.
 * `app_metadata.role` lo escribe el trigger de `supabase/migrations/00004_sincronizar_rol_jwt.sql` desde
 * `usuario`; una cuenta inactiva queda sin esa clave.
 * Si no hay un rol válido en `app_metadata`, retorna `null`.
 */
export function obtenerRolDesdeClaims(
  claims: Record<string, unknown> | null | undefined,
): UserRole | null {
  if (!claims || typeof claims !== "object") {
    return null;
  }

  const appMeta =
    typeof claims.app_metadata === "object" && claims.app_metadata !== null
      ? (claims.app_metadata as Record<string, unknown>)
      : undefined;

  const rol = appMeta?.role;
  return validarRolUsuario(rol) ? rol : null;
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
