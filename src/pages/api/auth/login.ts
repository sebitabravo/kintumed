import type { APIContext, APIRoute } from "astro";
import type { SupabaseClient } from "@supabase/supabase-js";
import { obtenerRolDesdeUsuario } from "@/lib/auth";
import { claveCuenta, esquemaLogin, estaBloqueada, inicioVentanaBloqueo } from "@/lib/login";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { registrarAcceso, resultadosRecientesLogin, type EntradaAuditoria } from "@/lib/supabase/auditoria";
import { obtenerRutaInicioPorRol } from "@/middleware";

const JSON_HEADERS = { "Content-Type": "application/json" };

interface Rechazo {
  status: number;
  codigo: string;
  mensaje: string;
}

const RECHAZOS = {
  origenInvalido: { status: 403, codigo: "origen_invalido", mensaje: "Origen no permitido (posible intento CSRF)" },
  jsonInvalido: { status: 400, codigo: "datos_invalidos", mensaje: "Formato JSON inválido" },
  datosInvalidos: {
    status: 400,
    codigo: "datos_invalidos",
    mensaje: "Correo electrónico válido y contraseña requeridos",
  },
  credencialesInvalidas: { status: 401, codigo: "credenciales_invalidas", mensaje: "Credenciales inválidas" },
  sinRol: { status: 403, codigo: "sin_rol", mensaje: "Usuario sin rol institucional asignado" },
  bloqueoTemporal: {
    status: 429,
    codigo: "bloqueo_temporal",
    mensaje: "Cuenta bloqueada temporalmente por intentos fallidos",
  },
  servicioNoDisponible: {
    status: 503,
    codigo: "servicio_no_disponible",
    mensaje: "No se pudo registrar el acceso; intente nuevamente",
  },
} as const satisfies Record<string, Rechazo>;

/**
 * Valida que el origen de la petición (Origin o Referer) coincida con el host del servidor.
 * Protege contra ataques de Login CSRF inducidos por formularios en sitios externos.
 */
export function validarOrigenPeticion(request: Request, url: URL): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.host !== url.host) {
        return false;
      }
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refererUrl = new URL(referer);
      if (refererUrl.host !== url.host) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

function rechazar(context: APIContext, esJson: boolean, rechazo: Rechazo): Response {
  if (esJson) {
    return new Response(JSON.stringify({ error: rechazo.mensaje }), {
      status: rechazo.status,
      headers: JSON_HEADERS,
    });
  }
  return context.redirect(`/login?error=${rechazo.codigo}`);
}

// null = cuerpo ilegible; la validación de campos la hace esquemaLogin.
async function leerEntrada(request: Request, esJson: boolean): Promise<unknown> {
  try {
    if (esJson) {
      return await request.json();
    }
    const formData = await request.formData();
    return { email: formData.get("email"), password: formData.get("password") };
  } catch {
    return null;
  }
}

// Astro lanza si el adaptador no expone la IP; la auditoría la admite nula.
function direccionCliente(context: APIContext): string | null {
  try {
    return context.clientAddress || null;
  } catch {
    return null;
  }
}

async function auditar(admin: SupabaseClient, entrada: EntradaAuditoria): Promise<boolean> {
  try {
    await registrarAcceso(admin, entrada);
    return true;
  } catch (error) {
    console.error("[auth/login] auditoria_acceso no disponible", error);
    return false;
  }
}

export const POST: APIRoute = async (context) => {
  const esJson = (context.request.headers.get("content-type") ?? "").includes("application/json");

  if (!validarOrigenPeticion(context.request, context.url)) {
    return rechazar(context, esJson, RECHAZOS.origenInvalido);
  }

  const entrada = await leerEntrada(context.request, esJson);
  if (entrada === null) {
    return rechazar(context, esJson, esJson ? RECHAZOS.jsonInvalido : RECHAZOS.datosInvalidos);
  }
  const datos = esquemaLogin.safeParse(entrada);
  if (!datos.success) {
    return rechazar(context, esJson, RECHAZOS.datosInvalidos);
  }
  const { email, password } = datos.data;

  const claveHmac =
    (typeof import.meta !== "undefined" && import.meta.env?.AUDIT_HMAC_KEY) ||
    (typeof process !== "undefined" && process.env?.AUDIT_HMAC_KEY) ||
    "";
  if (!claveHmac) {
    console.error("[auth/login] falta la variable de entorno AUDIT_HMAC_KEY");
    return rechazar(context, esJson, RECHAZOS.servicioNoDisponible);
  }

  const ahora = new Date();
  const contexto = {
    recurso: claveCuenta(email, claveHmac),
    ip: direccionCliente(context),
    userAgent: context.request.headers.get("user-agent"),
    ocurridoEn: ahora,
  };

  // CU-01: el bloqueo se decide antes de tocar Supabase Auth; sin bitácora no se autentica a ciegas.
  let admin: SupabaseClient;
  try {
    admin = crearClienteAdmin();
    const recientes = await resultadosRecientesLogin(admin, contexto.recurso, inicioVentanaBloqueo(ahora));
    if (estaBloqueada(recientes)) {
      await registrarAcceso(admin, { ...contexto, usuarioId: null, accion: "login_bloqueado", resultado: "rechazo" });
      return rechazar(context, esJson, RECHAZOS.bloqueoTemporal);
    }
  } catch (error) {
    console.error("[auth/login] auditoria_acceso no disponible", error);
    return rechazar(context, esJson, RECHAZOS.servicioNoDisponible);
  }

  const { data, error } = await context.locals.supabase.auth.signInWithPassword({ email, password });
  const autenticado = !error && data.user ? data.user : null;
  const rol = autenticado ? obtenerRolDesdeUsuario(autenticado) : null;

  if (!autenticado || !rol) {
    if (autenticado) {
      await context.locals.supabase.auth.signOut();
    }
    const auditado = await auditar(admin, { ...contexto, usuarioId: null, accion: "login", resultado: "rechazo" });
    if (!auditado) {
      return rechazar(context, esJson, RECHAZOS.servicioNoDisponible);
    }
    return rechazar(context, esJson, autenticado ? RECHAZOS.sinRol : RECHAZOS.credencialesInvalidas);
  }

  const auditado = await auditar(admin, {
    ...contexto,
    usuarioId: autenticado.id,
    accion: "login",
    resultado: "exito",
  });
  if (!auditado) {
    await context.locals.supabase.auth.signOut();
    return rechazar(context, esJson, RECHAZOS.servicioNoDisponible);
  }

  const redirectUrl = obtenerRutaInicioPorRol(rol);
  if (esJson) {
    return new Response(JSON.stringify({ ok: true, redirectUrl }), { status: 200, headers: JSON_HEADERS });
  }
  return context.redirect(redirectUrl);
};
