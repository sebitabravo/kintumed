import type { APIContext, APIRoute } from "astro";
import type { SupabaseClient } from "@supabase/supabase-js";
import { obtenerRolDesdeUsuario } from "@/lib/auth";
import { tieneFactorVerificado } from "@/lib/mfa/aal";
import { validarOrigenPeticion } from "@/lib/origen";
import { claveCuenta, esquemaLogin, MINUTOS_BLOQUEO } from "@/lib/login";
import { claveIpHmac, esIpBucle, limiteTasaLoginIp } from "@/lib/limite-tasa";
import { leerFormularioAcotado, leerJsonAcotado } from "@/lib/cuerpo";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { confirmarExitoLogin, reservarIntentoLogin } from "@/lib/supabase/bloqueo";
import { direccionCliente, registrarAcceso, type EntradaAuditoria } from "@/lib/supabase/auditoria";
import { COOKIE_RECUPERACION } from "@/lib/supabase/sello-recuperacion";
import { esProduccion } from "@/lib/supabase/server";
import { obtenerRutaInicioPorRol } from "@/middleware";

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const MAX_BYTES_LOGIN = 16 * 1024;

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
  cuerpoDemasiadoGrande: {
    status: 413,
    codigo: "cuerpo_demasiado_grande",
    mensaje: "El contenido supera el tamaño permitido",
  },
  servicioNoDisponible: {
    status: 503,
    codigo: "servicio_no_disponible",
    mensaje: "No se pudo registrar el acceso; intente nuevamente",
  },
} as const satisfies Record<string, Rechazo>;

function rechazar(
  context: APIContext,
  esJson: boolean,
  rechazo: Rechazo,
  opciones?: { reintentarEnSegundos?: number },
): Response {
  const reintentar = opciones?.reintentarEnSegundos
    ?? (rechazo.status === 429 ? MINUTOS_BLOQUEO * 60 : undefined);
  if (esJson) {
    return new Response(JSON.stringify({ error: rechazo.mensaje }), {
      status: rechazo.status,
      headers: reintentar ? { ...JSON_HEADERS, "Retry-After": String(reintentar) } : JSON_HEADERS,
    });
  }
  const respuesta = context.redirect(`/login?error=${rechazo.codigo}`);
  respuesta.headers.set("Cache-Control", "no-store");
  if (reintentar) respuesta.headers.set("Retry-After", String(reintentar));
  return respuesta;
}

type ResultadoEntrada =
  | { ok: true; entrada: unknown }
  | { ok: false; codigo: "cuerpo_demasiado_grande" | "datos_invalidos" };

async function leerEntrada(request: Request, esJson: boolean): Promise<ResultadoEntrada> {
  if (esJson) {
    const resultado = await leerJsonAcotado(request, { maximoBytes: MAX_BYTES_LOGIN });
    return resultado.ok ? { ok: true, entrada: resultado.entrada } : { ok: false, codigo: resultado.codigo };
  }

  const resultado = await leerFormularioAcotado(request, { maximoBytes: MAX_BYTES_LOGIN });
  if (!resultado.ok) return { ok: false, codigo: resultado.codigo };
  const { formulario } = resultado;
  return { ok: true, entrada: { email: formulario.get("email"), password: formulario.get("password") } };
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

  const resultadoEntrada = await leerEntrada(context.request, esJson);
  if (!resultadoEntrada.ok) {
    const rechazo = resultadoEntrada.codigo === "cuerpo_demasiado_grande"
      ? RECHAZOS.cuerpoDemasiadoGrande
      : esJson ? RECHAZOS.jsonInvalido : RECHAZOS.datosInvalidos;
    return rechazar(context, esJson, rechazo);
  }
  const datos = esquemaLogin.safeParse(resultadoEntrada.entrada);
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
  const ip = direccionCliente(context);
  if (ip && (esProduccion() || !esIpBucle(ip))) {
    const limiteIp = limiteTasaLoginIp.consumir(claveIpHmac(ip, claveHmac), ahora.getTime());
    if (!limiteIp.permitido) {
      return rechazar(context, esJson, RECHAZOS.bloqueoTemporal, {
        reintentarEnSegundos: limiteIp.reintentarEnSegundos,
      });
    }
  }
  const contexto = {
    recurso: claveCuenta(email, claveHmac),
    ip,
    userAgent: context.request.headers.get("user-agent"),
    ocurridoEn: ahora,
  };

  // CU-01: reservar en la base antes de Auth evita que peticiones paralelas pasen juntas.
  let admin: SupabaseClient;
  try {
    admin = crearClienteAdmin();
    const permitido = await reservarIntentoLogin(admin, contexto.recurso, ahora);
    if (!permitido) {
      await registrarAcceso(admin, { ...contexto, usuarioId: null, accion: "login_bloqueado", resultado: "rechazo" });
      return rechazar(context, esJson, RECHAZOS.bloqueoTemporal);
    }
  } catch (error) {
    console.error("[auth/login] auditoria_acceso no disponible", error);
    return rechazar(context, esJson, RECHAZOS.servicioNoDisponible);
  }

  const sesion = await context.locals.supabase.auth.signInWithPassword({ email, password }).catch(() => null);
  const estadoAuth = sesion?.error?.status;
  const authNoDisponible = !sesion || estadoAuth === 0 || (estadoAuth ?? 0) >= 500;
  const autenticado = sesion && !sesion.error ? sesion.data.user : null;
  const rol = autenticado ? obtenerRolDesdeUsuario(autenticado) : null;

  if (!autenticado || !rol) {
    if (autenticado) {
      await context.locals.supabase.auth.signOut({ scope: "local" });
    }
    const auditado = await auditar(admin, { ...contexto, usuarioId: null, accion: "login", resultado: "rechazo" });
    if (!auditado || authNoDisponible) {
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
    await context.locals.supabase.auth.signOut({ scope: "local" });
    return rechazar(context, esJson, RECHAZOS.servicioNoDisponible);
  }

  try {
    await confirmarExitoLogin(admin, contexto.recurso);
  } catch (error) {
    console.error("[auth/login] no se pudo confirmar el éxito del login", error);
    await context.locals.supabase.auth.signOut({ scope: "local" });
    return rechazar(context, esJson, RECHAZOS.servicioNoDisponible);
  }

  context.cookies?.delete(COOKIE_RECUPERACION, { path: "/" });
  // El middleware vuelve a exigir el código si la sesión queda aal1; aquí solo se evita el salto intermedio.
  const redirectUrl = tieneFactorVerificado(autenticado.factors) ? "/login/mfa" : obtenerRutaInicioPorRol(rol);
  if (esJson) {
    return new Response(JSON.stringify({ ok: true, redirectUrl }), { status: 200, headers: JSON_HEADERS });
  }
  const respuesta = context.redirect(redirectUrl);
  respuesta.headers.set("Cache-Control", "no-store");
  return respuesta;
};
