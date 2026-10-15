import { defineMiddleware } from "astro:middleware";
import type { UserRole } from "@/db/enums";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearSesionUsuario, obtenerRolDesdeUsuario } from "@/lib/auth";

/**
 * Matriz de reglas de acceso por rol según prefijo de ruta protegida.
 */
export const REGLAS_RUTAS_ROLES: Record<string, readonly UserRole[]> = {
  "/admin": ["admin"],
  "/consola": ["operadora", "gestor_cama", "jefatura", "admin", "auditor"],
  "/pwa": ["tripulacion", "admin"],
};

/**
 * Normaliza la ruta eliminando la barra final si no es la raíz.
 */
export function normalizarRuta(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * Comprueba si una ruta o recurso estático es público y no requiere autenticación.
 */
export function esRutaPublica(pathname: string): boolean {
  const normalizada = normalizarRuta(pathname);

  // Si la ruta pertenece a un módulo protegido por roles, nunca es pública
  const esProtegida = Object.keys(REGLAS_RUTAS_ROLES).some(
    (prefijo) => normalizada === prefijo || normalizada.startsWith(`${prefijo}/`),
  );
  if (esProtegida) {
    return false;
  }

  // Activos estáticos de Astro y archivos web estándar
  if (
    pathname.startsWith("/_astro/") ||
    pathname.startsWith("/_image") ||
    pathname === "/favicon.ico" ||
    pathname === "/robots.txt" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sitemap-index.xml" ||
    (!normalizada.startsWith("/api/") &&
      /\.(?:png|jpg|jpeg|svg|webp|ico|css|js|woff|woff2|ttf|map)$/i.test(pathname))
  ) {
    return true;
  }

  const rutasPublicas = [
    "/",
    "/login",
    "/api/auth/login",
    "/api/auth/callback",
    "/api/auth/logout",
  ];

  return rutasPublicas.includes(normalizada);
}

/**
 * Retorna la ruta de inicio por defecto según el rol del usuario.
 */
export function obtenerRutaInicioPorRol(rol: UserRole): string {
  switch (rol) {
    case "tripulacion":
      return "/pwa";
    case "admin":
      return "/admin";
    case "operadora":
    case "gestor_cama":
    case "jefatura":
    case "auditor":
    default:
      return "/consola";
  }
}

/**
 * Obtiene los roles permitidos para una ruta si tiene restricción específica.
 */
export function obtenerRolesPermitidos(pathname: string): readonly UserRole[] | null {
  const normalizada = normalizarRuta(pathname);
  for (const [prefijo, roles] of Object.entries(REGLAS_RUTAS_ROLES)) {
    if (normalizada === prefijo || normalizada.startsWith(`${prefijo}/`)) {
      return roles;
    }
  }
  return null;
}

/**
 * Evalúa si un rol tiene autorización suficiente para acceder a una ruta protegida.
 */
export function tienePermisoRuta(pathname: string, rol: UserRole): boolean {
  const rolesPermitidos = obtenerRolesPermitidos(pathname);
  if (!rolesPermitidos) {
    return true;
  }
  return rolesPermitidos.includes(rol);
}

/**
 * Middleware central de Astro para autenticación Supabase SSR,
 * inyección de sesión en locals y control de acceso basado en roles (RBAC).
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const supabase = crearClienteServidor(context.cookies);
  context.locals.supabase = supabase;
  context.locals.user = null;

  try {
    const {
      data: { user: authUser },
      error,
    } = await supabase.auth.getUser();

    if (authUser && !error) {
      const rol = obtenerRolDesdeUsuario(authUser);
      if (rol) {
        context.locals.user = crearSesionUsuario(authUser, rol);
      }
    }
  } catch {
    context.locals.user = null;
  }

  const pathname = context.url.pathname;
  const rutaNormalizada = normalizarRuta(pathname);

  // Redirigir a usuario autenticado fuera de /login a su vista de inicio
  if (rutaNormalizada === "/login" && context.locals.user) {
    return context.redirect(obtenerRutaInicioPorRol(context.locals.user.rol));
  }

  // Rutas públicas y recursos estáticos
  if (esRutaPublica(pathname)) {
    return next();
  }

  // Rutas protegidas sin autenticación
  if (!context.locals.user) {
    return context.redirect("/login");
  }

  // Control de autorización por roles (RBAC)
  if (!tienePermisoRuta(pathname, context.locals.user.rol)) {
    return context.redirect(obtenerRutaInicioPorRol(context.locals.user.rol));
  }

  return next();
});
