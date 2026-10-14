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
 * Por motivos de seguridad, la fuente exclusiva y no editable por el cliente es `app_metadata`
 * (controlado por el servidor). NUNCA se utiliza `user_metadata` para prevenir escaladas de privilegios.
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

  const candidatos = [appMeta?.role, appMeta?.user_role];

  for (const candidato of candidatos) {
    if (validarRolUsuario(candidato)) {
      return candidato;
    }
  }

  return null;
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

  const appRole = user.app_metadata?.role ?? user.app_metadata?.user_role;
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
