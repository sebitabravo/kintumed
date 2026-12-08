// Cambio de contraseña obligatorio (AAL de contraseña). Funciones puras: el middleware decide con ellas.
import { z } from "zod";

export const CLAVE_DEBE_CAMBIAR = "debe_cambiar_clave";
export const RUTA_CAMBIO_CLAVE = "/cuenta/clave";
export const CODIGO_CAMBIO_CLAVE_REQUERIDO = "cambio_clave_requerido";

// Rutas que sirven mientras la clave está vencida: cambiarla, cerrar sesión y sincronizar. La sincronización
// entrega lo que la tripulación ya registró sin conexión: un 403 lo dejaría «en revisión» como si fuera inválido.
const RUTAS_EXENTAS = new Set([
  RUTA_CAMBIO_CLAVE,
  "/api/cuenta/clave",
  "/api/cuenta/recuperacion",
  "/logout",
  "/api/auth/logout",
  "/api/sync",
]);

// Solo true exacto: un valor ajeno no debe bloquear ni desbloquear por accidente.
const esquemaMetadatos = z.object({ [CLAVE_DEBE_CAMBIAR]: z.literal(true) }).partial();

export function debeCambiarClave(usuario: { app_metadata?: unknown } | null | undefined): boolean {
  if (!usuario) return false;
  return esquemaMetadatos.safeParse(usuario.app_metadata).data?.[CLAVE_DEBE_CAMBIAR] === true;
}

export function esRutaExentaDeCambioClave(pathname: string): boolean {
  const normalizada = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return RUTAS_EXENTAS.has(normalizada);
}

// Devuelve un objeto nuevo: GoTrue puede reemplazar app_metadata entero, así que el llamador envía siempre el completo.
export function fijarMarcaCambioClave(
  appMetadata: Record<string, unknown> | undefined,
  valor: boolean,
): Record<string, unknown> {
  return { ...(appMetadata ?? {}), [CLAVE_DEBE_CAMBIAR]: valor };
}
