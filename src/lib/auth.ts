import type { User } from "@supabase/supabase-js";
import { USER_ROLES, type UserRole } from "@/db/enums";

export { USER_ROLES, type UserRole };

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
 * Por motivos de seguridad, prioriza `app_metadata` (gestionado por el servidor)
 * por encima de `user_metadata` (que podría ser modificado por el usuario si la política lo permite).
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

  const userMeta =
    typeof claims.user_metadata === "object" && claims.user_metadata !== null
      ? (claims.user_metadata as Record<string, unknown>)
      : undefined;

  const candidatos = [
    appMeta?.role,
    appMeta?.user_role,
    claims.user_role,
    claims.role,
    userMeta?.role,
    userMeta?.user_role,
  ];

  for (const candidato of candidatos) {
    if (validarRolUsuario(candidato)) {
      return candidato;
    }
  }

  return null;
}

/**
 * Extrae y valida el rol a partir de una instancia de User de Supabase.
 */
export function obtenerRolDesdeUsuario(
  user: User | null | undefined,
): UserRole | null {
  if (!user) {
    return null;
  }

  const appRole = user.app_metadata?.role ?? user.app_metadata?.user_role;
  if (validarRolUsuario(appRole)) {
    return appRole;
  }

  const userRole = user.user_metadata?.role ?? user.user_metadata?.user_role;
  if (validarRolUsuario(userRole)) {
    return userRole;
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
