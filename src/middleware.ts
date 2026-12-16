import type { APIContext, MiddlewareNext } from "astro";
import { defineMiddleware } from "astro:middleware";
import { USER_ROLES, type UserRole } from "@/db/enums";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearSesionUsuario, obtenerRolDesdeUsuario } from "@/lib/auth";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { direccionCliente, registrarAcceso } from "@/lib/supabase/auditoria";
import {
  CODIGO_CAMBIO_CLAVE_REQUERIDO,
  RUTA_CAMBIO_CLAVE,
  debeCambiarClave,
  esRutaExentaDeCambioClave,
} from "@/lib/clave/exigencia";
import { adjuntarIdPeticion, generarIdPeticion } from "@/lib/peticion";
import {
  conContextoPeticion,
  registrarPeticionHttp,
  sanitizarIdPeticionEntrante,
} from "@/lib/registro";
import {
  esSesionRecuperacion,
  leerNivelAal,
  requiereConfinamientoRecuperacion,
  requiereEnrolamientoAdmin,
  requiereVerificacionSegundoFactor,
  SIN_MFA,
  segundoFactorPendiente,
  tieneFactorVerificado,
} from "@/lib/mfa/aal";
import { COOKIE_RECUPERACION, validarSelloRecuperacion } from "@/lib/supabase/sello-recuperacion";

/**
 * Matriz de reglas de acceso por rol según prefijo de ruta protegida.
 */
export const REGLAS_RUTAS_ROLES: Record<string, readonly UserRole[]> = {
  // KIN-029 (RF-17, CU-15): la auditoría de accesos se abre a Jefatura; el resto de /admin sigue
  // solo para admin. Deben preceder a `/admin` y `/api/admin` porque la coincidencia es por orden
  // de prefijo.
  "/admin/auditoria": ["jefatura", "admin"],
  "/api/admin/auditoria": ["jefatura", "admin"],
  "/admin": ["admin"],
  // Debe preceder a `/consola` porque la coincidencia es por orden de prefijo.
  "/consola/indicadores": ["jefatura"],
  "/consola": ["operadora", "gestor_cama", "jefatura", "admin", "auditor"],
  "/pwa": ["tripulacion", "admin"],
  "/api/solicitudes": ["operadora"],
  "/api/atenciones": ["tripulacion"], // KIN-015 (#21), D-82: la RLS y los triggers revalidan la asignación.
  "/api/sync": ["tripulacion"], // KIN-018 (#24): sincronización offline de la PWA; la RPC revalida rol y usuarioId.
  "/api/intentos-cama": ["gestor_cama"],
  "/api/suspensiones-cama": ["gestor_cama"],
  // KIN-011 (CU-08): lectura de la bandeja para los cinco roles de consola; la RLS revalida en BD.
  "/api/bandeja": ["operadora", "gestor_cama", "jefatura", "admin", "auditor"],
  "/api/indicadores": ["jefatura"],
  // KIN-027 (CU-12): exportación agregada; solo jefatura genera archivos en el handler.
  "/api/exportacion": ["jefatura", "admin", "auditor"],
  // KIN-028 (CU-13, CU-14): excepción autorizada por el dueño; las RPC de administración revalidan al admin en BD.
  "/api/admin": ["admin"],
  // Cuenta propia (clave y segundo factor): cualquier rol autenticado. El código se exige en resolverAcceso.
  "/cuenta": USER_ROLES,
  "/api/cuenta": USER_ROLES,
};

// Algunas rutas comparten URL, pero restringen la escritura más que la lectura.
export const REGLAS_METODOS_RUTAS_ROLES: Record<string, readonly UserRole[]> = {
  "POST /api/exportacion": ["jefatura"], // KIN-027 (CU-12): solo Jefatura genera archivos.
};

const RUTAS_SIN_SESION = new Set(["/estado", "/manual", "/api/health", "/api/cron/keep-alive", "/api/cron/cierre-mes"]);

// Rutas que solo exigen sesión, sin rol específico.
const RUTAS_ACCESIBLES_POR_ROL_AUTENTICADO = new Set([
  "/logout",
  "/api/auth/token",
  // Alta, baja y verificación del segundo factor: cualquier rol con sesión. Cada una exige su propio AAL.
  "/api/auth/mfa/alta",
  "/api/auth/mfa/confirmar-alta",
  "/api/auth/mfa/baja",
  "/api/auth/mfa/verificar",
]);


const respuestaErrorApi = (estado: number, error: string): Response =>
  new Response(JSON.stringify({ error }), {
    status: estado,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

// Vite sustituye la política de astro.config.mjs, la misma que se sirve para los archivos estáticos.
declare const __SECURITY_HEADERS__: Readonly<Record<string, string>>;

/**
 * Normaliza la ruta eliminando la barra final si no es la raíz.
 */
export function normalizarRuta(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

function esRutaProtegida(normalizada: string): boolean {
  return Object.keys(REGLAS_RUTAS_ROLES).some(
    (prefijo) => normalizada === prefijo || normalizada.startsWith(`${prefijo}/`),
  );
}

/**
 * Activos estáticos de Astro y archivos web estándar: no requieren sesión ni consultan Supabase Auth.
 * Los módulos protegidos y los endpoints /api nunca califican, aunque terminen en una extensión estática.
 */
export function esRecursoEstatico(pathname: string): boolean {
  const normalizada = normalizarRuta(pathname);
  if (normalizada === "/pwa/sin-conexion") return true;
  if (esRutaProtegida(normalizada) || normalizada.startsWith("/api/")) {
    return false;
  }
  return (
    pathname.startsWith("/_astro/") ||
    pathname.startsWith("/_image") ||
    pathname === "/favicon.ico" ||
    pathname === "/robots.txt" ||
    pathname === "/.well-known/security.txt" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sitemap-index.xml" ||
    /\.(?:png|jpg|jpeg|svg|webp|ico|css|js|woff|woff2|ttf|map)$/i.test(pathname)
  );
}

/**
 * Comprueba si una ruta o recurso estático es público y no requiere autenticación.
 */
export function esRutaPublica(pathname: string): boolean {
  const normalizada = normalizarRuta(pathname);
  if (normalizada === "/pwa/sin-conexion" || RUTAS_SIN_SESION.has(normalizada)) return true;
  if (esRutaProtegida(normalizada)) {
    return false;
  }
  if (esRecursoEstatico(pathname)) {
    return true;
  }

  const rutasPublicas = [
    "/",
    "/login",
    "/api/auth/login",
    "/api/auth/logout",
    "/recuperar-clave",
    "/api/auth/recuperar-clave",
    "/auth/recuperacion",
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
export function obtenerRolesPermitidos(pathname: string, method?: string): readonly UserRole[] | null {
  const normalizada = normalizarRuta(pathname);
  const reglaMetodo = method
    ? REGLAS_METODOS_RUTAS_ROLES[`${method.toUpperCase()} ${normalizada}`]
    : undefined;
  if (reglaMetodo) return reglaMetodo;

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
export function tienePermisoRuta(pathname: string, rol: UserRole, method?: string): boolean {
  const normalizada = normalizarRuta(pathname);
  const rolesPermitidos = obtenerRolesPermitidos(normalizada, method);
  return rolesPermitidos
    ? rolesPermitidos.includes(rol)
    : RUTAS_ACCESIBLES_POR_ROL_AUTENTICADO.has(normalizada);
}

// Un fallo de auditoría no altera la denegación: el usuario recibe la misma respuesta con o sin registro.
async function registrarAccesoDenegado(context: APIContext, usuarioId: string): Promise<void> {
  try {
    await registrarAcceso(crearClienteAdmin(), {
      usuarioId,
      accion: "acceso_denegado",
      recurso: normalizarRuta(context.url.pathname),
      resultado: "rechazo",
      ip: direccionCliente(context),
      userAgent: context.request.headers.get("user-agent"),
      ocurridoEn: new Date(),
    });
  } catch (error) {
    console.error("[middleware] auditoria_acceso no disponible", error);
  }
}

async function resolverAcceso(context: APIContext, next: MiddlewareNext): Promise<Response> {
  const rutaNormalizada = normalizarRuta(context.url.pathname);
  const usuario = context.locals.user;
  const mfa = context.locals.mfa ?? SIN_MFA;
  const esApi = rutaNormalizada.startsWith("/api/");
  const selloRecuperacionValido = usuario !== null &&
    validarSelloRecuperacion(context.cookies.get(COOKIE_RECUPERACION)?.value, usuario.id);
  const enRecuperacion = usuario !== null && (Boolean(context.locals.sesionRecuperacion) || selloRecuperacionValido);
  const destinoTrasMfa = (rol: UserRole): string =>
    enRecuperacion ? `${RUTA_CAMBIO_CLAVE}?recuperacion=1` : obtenerRutaInicioPorRol(rol);

  // Redirigir a usuario autenticado fuera de /login a su vista de inicio, al código MFA o al cierre de recuperación.
  if (rutaNormalizada === "/login" && usuario) {
    return context.redirect(segundoFactorPendiente(mfa) ? "/login/mfa" : destinoTrasMfa(usuario.rol));
  }

  // Vercel fija el estado 404 de una dirección inexistente: una redirección desde aquí llega como página en blanco.
  if (esRutaPublica(context.url.pathname) || (context.routePattern === "/404" && !esApi)) {
    return next();
  }

  if (rutaNormalizada === "/login/mfa") {
    if (!usuario) return context.redirect("/login");
    return segundoFactorPendiente(mfa) ? next() : context.redirect(destinoTrasMfa(usuario.rol));
  }

  if (!usuario) {
    if (esApi) {
      return respuestaErrorApi(401, "sesion_requerida");
    }
    return context.redirect("/login");
  }

  // El segundo factor va antes que cualquier otro paso: incluso durante recuperación, GoTrue exige aal2 para updateUser.
  if (requiereVerificacionSegundoFactor({ ruta: rutaNormalizada, ...mfa })) {
    return esApi ? respuestaErrorApi(403, "mfa_requerido") : context.redirect("/login/mfa");
  }

  // Confinamiento de recuperación: una sesión nacida de verifyOtp(recovery) solo puede cambiar su clave o cerrarse.
  if (requiereConfinamientoRecuperacion({ recuperacionActiva: enRecuperacion, ruta: rutaNormalizada, ...mfa })) {
    return esApi
      ? respuestaErrorApi(403, "recuperacion_clave_pendiente")
      : context.redirect(`${RUTA_CAMBIO_CLAVE}?recuperacion=1`);
  }

  // Cambio de clave obligatorio. Con el segundo factor pendiente el código va primero: si la clave fuera
  // primero, /login/mfa y /cuenta/clave se redirigirían entre sí sin fin.
  if (
    !segundoFactorPendiente(mfa) &&
    debeCambiarClave(usuario.user) &&
    !esRutaExentaDeCambioClave(context.url.pathname)
  ) {
    return esApi
      ? respuestaErrorApi(403, CODIGO_CAMBIO_CLAVE_REQUERIDO)
      : context.redirect(RUTA_CAMBIO_CLAVE);
  }

  // Control de autorización por roles (RBAC)
  if (!tienePermisoRuta(context.url.pathname, usuario.rol, context.request.method)) {
    await registrarAccesoDenegado(context, usuario.id);
    if (esApi) {
      return respuestaErrorApi(403, "rol_no_autorizado");
    }
    return context.redirect(obtenerRutaInicioPorRol(usuario.rol));
  }

  // ASVS V4.3.1: el administrador opera /admin y /api/admin solo con un segundo factor enrolado y verificado.
  if (requiereEnrolamientoAdmin({ rol: usuario.rol, ruta: rutaNormalizada, ...mfa })) {
    return esApi
      ? respuestaErrorApi(403, "mfa_requerido")
      : context.redirect("/cuenta/mfa?motivo=mfa_requerido");
  }

  return next();
}

function withSecurityHeaders(response: Response): Response {
  const protegerTokenRecuperacion = response.headers.get("Referrer-Policy") === "no-referrer";

  Object.entries(__SECURITY_HEADERS__).forEach(([nombre, valor]) => {
    // El token de recuperación llega en la URL; no exponerlo como Referer.
    if (nombre === "Referrer-Policy" && protegerTokenRecuperacion) return;
    response.headers.set(nombre, valor);
  });
  return response;
}

/**
 * Middleware central de Astro para autenticación Supabase SSR,
 * inyección de sesión en locals y control de acceso basado en roles (RBAC).
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const inicioMs = performance.now();
  const idEntrante = context.isPrerendered
    ? null
    : sanitizarIdPeticionEntrante(context.request.headers.get("x-request-id"));
  const idPeticion = idEntrante ?? generarIdPeticion();
  const ruta = normalizarRuta(context.url.pathname);
  const metodo = context.request.method;
  context.locals.idPeticion = idPeticion;

  return conContextoPeticion({ idPeticion, ruta, metodo }, async () => {
    if (esRecursoEstatico(context.url.pathname) || RUTAS_SIN_SESION.has(ruta)) {
      const estatica = withSecurityHeaders(await adjuntarIdPeticion(await next(), idPeticion));
      registrarPeticionHttp({ estado: estatica.status, duracionMs: performance.now() - inicioMs, ruta, metodo });
      return estatica;
    }

    const cabeceras = new Headers();
    const supabase = crearClienteServidor({ request: context.request, cookies: context.cookies, cabeceras });
    context.locals.supabase = supabase;
    context.locals.user = null;
    context.locals.mfa = SIN_MFA;
    context.locals.sesionRecuperacion = false;
    context.locals.sesionExpiraEn = undefined;

    try {
      const {
        data: { user: authUser },
        error,
      } = await supabase.auth.getUser();

      if (authUser && !error) {
        const rol = obtenerRolDesdeUsuario(authUser);
        if (rol) {
          context.locals.user = crearSesionUsuario(authUser, rol);
          context.locals.mfa = { aal: null, factorVerificado: tieneFactorVerificado(authUser.factors) };
          // getUser ya validó la sesión; getSession solo aporta su vencimiento almacenado. La comparación de
          // usuario evita publicar el vencimiento de otra sesión si la cookie no coincide con el usuario validado.
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user.id === authUser.id) {
            context.locals.sesionExpiraEn = session.expires_at;
            context.locals.mfa = { ...context.locals.mfa, aal: leerNivelAal(session.access_token) };
            context.locals.sesionRecuperacion = esSesionRecuperacion(session.access_token);
          }
        }
      }
    } catch {
      context.locals.user = null;
    }

    let respuesta: Response;
    try {
      respuesta = await resolverAcceso(context, next);
    } catch (error) {
      console.error("[middleware] error no controlado", {
        idPeticion,
        causa: error instanceof Error ? error.name : "desconocida",
      });
      registrarPeticionHttp({ estado: 500, duracionMs: performance.now() - inicioMs, ruta, metodo });
      throw error;
    }
    cabeceras.forEach((valor, nombre) => respuesta.headers.set(nombre, valor));
    if (context.locals.user && !respuesta.headers.get("Cache-Control")?.includes("no-store")) {
      respuesta.headers.set("Cache-Control", "private, no-store");
    }
    const tipoContenido = respuesta.headers.get("Content-Type")?.toLowerCase() ?? "";
    if (
      ruta.startsWith("/api/") &&
      tipoContenido.startsWith("application/json") &&
      !respuesta.headers.has("Content-Disposition")
    ) {
      respuesta.headers.set("Content-Disposition", 'attachment; filename="api.json"');
    }
    const final = withSecurityHeaders(await adjuntarIdPeticion(respuesta, idPeticion));
    registrarPeticionHttp({ estado: final.status, duracionMs: performance.now() - inicioMs, ruta, metodo });
    return final;
  });
});
