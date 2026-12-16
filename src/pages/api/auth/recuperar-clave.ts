import type { APIRoute } from "astro";
import { obtenerRolDesdeUsuario } from "@/lib/auth";
import { esquemaConfirmacionRecuperacion, esquemaSolicitudRecuperacion } from "@/lib/clave/recuperacion";
import { leerFormularioAcotado } from "@/lib/cuerpo";
import { claveIpHmac, esIpBucle, limiteTasaRecuperacionIp } from "@/lib/limite-tasa";
import { tieneFactorVerificado } from "@/lib/mfa/aal";
import { claveRecuperacion } from "@/lib/mfa/codigo";
import { validarOrigenPeticion } from "@/lib/origen";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { direccionCliente, registrarAcceso } from "@/lib/supabase/auditoria";
import { reservarIntentoLogin } from "@/lib/supabase/bloqueo";
import { leerClaveHmacAuditoria } from "@/lib/supabase/mfa";
import {
  COOKIE_RECUPERACION,
  crearSelloRecuperacion,
  DURACION_RECUPERACION_MS,
} from "@/lib/supabase/sello-recuperacion";
import { esProduccion } from "@/lib/supabase/server";

const AVISO_SOLICITUD = "/recuperar-clave?aviso=solicitud_enviada";
const AVISO_DATOS = "/recuperar-clave?aviso=datos_invalidos";
const AVISO_ENLACE = "/recuperar-clave?aviso=enlace_invalido";
const PAGINA_CAMBIO_CLAVE = "/cuenta/clave?recuperacion=1";
const ORIGEN_RECUPERACION_PRODUCCION = "https://kintumed.vercel.app";
const ORIGEN_RECUPERACION_LOCAL = "http://127.0.0.1:4321";
const ORIGENES_LOCALES_RECUPERACION = new Set([
  "http://localhost:4321",
  ORIGEN_RECUPERACION_LOCAL,
]);

function leerOrigenProduccionConfigurado(): string {
  const configurado =
    (typeof import.meta !== "undefined" && import.meta.env?.PUBLIC_SITE_URL) ||
    (typeof process !== "undefined" && process.env?.PUBLIC_SITE_URL) ||
    "";
  if (typeof configurado === "string" && configurado.trim()) {
    try {
      const parsed = new URL(configurado.trim());
      if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.origin;
    } catch {
      // Respaldo al origen canónico si la variable está malformada.
    }
  }
  return ORIGEN_RECUPERACION_PRODUCCION;
}

function crearUrlRedireccion(url: URL): string {
  const origen = ORIGENES_LOCALES_RECUPERACION.has(url.origin)
    ? ORIGEN_RECUPERACION_LOCAL
    : leerOrigenProduccionConfigurado();
  return new URL("/auth/recuperacion", origen).toString();
}

function redirigirConNoStore(destino: string, status = 302, cabecerasExtra: Record<string, string> = {}): Response {
  return new Response(null, {
    status,
    headers: {
      Location: destino,
      "Cache-Control": "no-store",
      ...cabecerasExtra,
    },
  });
}

function redirigirRecuperacion(destino: string, cabecerasExtra: Record<string, string> = {}): Response {
  return redirigirConNoStore(destino, 303, {
    "Referrer-Policy": "no-referrer",
    ...cabecerasExtra,
  });
}

export const POST: APIRoute = async (context) => {
  if (!validarOrigenPeticion(context.request, context.url)) return new Response(null, { status: 403 });

  const lectura = await leerFormularioAcotado(context.request, { maximoBytes: 4 * 1024 });
  if (!lectura.ok) return redirigirConNoStore(AVISO_DATOS);

  const ip = direccionCliente(context);
  const userAgent = context.request.headers.get("user-agent");
  const formulario = Object.fromEntries(lectura.formulario);
  const esConfirmacion = Object.hasOwn(formulario, "accion");

  const claveHmac = leerClaveHmacAuditoria();
  if (!claveHmac) {
    console.error("[auth/recuperar-clave] falta AUDIT_HMAC_KEY");
    return esConfirmacion ? redirigirRecuperacion(AVISO_ENLACE) : redirigirConNoStore(AVISO_SOLICITUD);
  }

  const ahora = new Date();
  if (ip && (esProduccion() || !esIpBucle(ip))) {
    const limiteIp = limiteTasaRecuperacionIp.consumir(claveIpHmac(ip, claveHmac), ahora.getTime());
    if (!limiteIp.permitido) {
      const retryAfter = { "Retry-After": String(limiteIp.reintentarEnSegundos) };
      return esConfirmacion
        ? redirigirRecuperacion(AVISO_ENLACE, retryAfter)
        : redirigirConNoStore(AVISO_SOLICITUD, 302, retryAfter);
    }
  }

  if (esConfirmacion) {
    const confirmacion = esquemaConfirmacionRecuperacion.safeParse(formulario);
    if (!confirmacion.success) return redirigirRecuperacion(AVISO_ENLACE);

    const auditarRechazoConfirmacion = async () => {
      try {
        await registrarAcceso(crearClienteAdmin(), {
          usuarioId: null,
          accion: "recuperacion_confirmada",
          recurso: "recuperacion",
          resultado: "rechazo",
          ip,
          userAgent,
          ocurridoEn: new Date(),
        });
      } catch (errorAuditoria) {
        console.error(
          "[auth/recuperacion] auditoria_acceso no disponible",
          errorAuditoria instanceof Error ? errorAuditoria.name : "desconocido",
        );
      }
    };

    try {
      const { data, error } = await context.locals.supabase.auth.verifyOtp({
        token_hash: confirmacion.data.token_hash,
        type: "recovery",
      });
      const usuario = !error ? data.user : null;
      const rol = usuario ? obtenerRolDesdeUsuario(usuario) : null;
      if (!usuario || !rol) {
        if (usuario) await context.locals.supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
        await auditarRechazoConfirmacion();
        return redirigirRecuperacion(AVISO_ENLACE);
      }

      const expiraEn = Date.now() + DURACION_RECUPERACION_MS;
      context.cookies.set(COOKIE_RECUPERACION, crearSelloRecuperacion(usuario.id, expiraEn), {
        httpOnly: true,
        secure: esProduccion(),
        sameSite: "strict",
        path: "/",
        maxAge: Math.floor(DURACION_RECUPERACION_MS / 1000),
      });

      try {
        await registrarAcceso(crearClienteAdmin(), {
          usuarioId: usuario.id,
          accion: "recuperacion_confirmada",
          recurso: `usuario:${usuario.id}`,
          resultado: "exito",
          ip,
          userAgent,
          ocurridoEn: new Date(),
        });
      } catch (errorAuditoria) {
        console.error(
          "[auth/recuperacion] auditoria_acceso no disponible",
          errorAuditoria instanceof Error ? errorAuditoria.name : "desconocido",
        );
      }

      const destino = tieneFactorVerificado(usuario.factors) ? "/login/mfa" : PAGINA_CAMBIO_CLAVE;
      return redirigirRecuperacion(destino);
    } catch (error) {
      console.error("[auth/recuperacion] enlace no válido", error instanceof Error ? error.name : "desconocido");
      await auditarRechazoConfirmacion();
      return redirigirRecuperacion(AVISO_ENLACE);
    }
  }

  const validado = esquemaSolicitudRecuperacion.safeParse(formulario);
  if (!validado.success) return redirigirConNoStore(AVISO_DATOS);

  const recurso = claveRecuperacion(validado.data.email, claveHmac);
  let admin;
  try {
    admin = crearClienteAdmin();
    const permitido = await reservarIntentoLogin(admin, recurso, ahora);
    if (!permitido) {
      await registrarAcceso(admin, {
        usuarioId: null,
        accion: "recuperacion_solicitada",
        recurso,
        resultado: "rechazo",
        ip,
        userAgent,
        ocurridoEn: ahora,
      }).catch(() => undefined);
      // Misma redirección genérica para no revelar cuentas ni umbrales de bloqueo.
      return redirigirConNoStore(AVISO_SOLICITUD);
    }
  } catch (error) {
    console.error(
      "[auth/recuperar-clave] control de tasa no disponible",
      error instanceof Error ? error.name : "desconocido",
    );
    return redirigirConNoStore(AVISO_SOLICITUD);
  }

  const redirectTo = crearUrlRedireccion(context.url);
  const { error } = await context.locals.supabase.auth.resetPasswordForEmail(validado.data.email, { redirectTo })
    .catch((causa: unknown) => {
      console.error("[auth/recuperar-clave] solicitud fallida", causa instanceof Error ? causa.name : "desconocida");
      return { data: {}, error: { code: "auth_no_disponible" } };
    });
  if (error) console.error("[auth/recuperar-clave] solicitud fallida", error.code ?? "desconocida");

  await registrarAcceso(admin, {
    usuarioId: null,
    accion: "recuperacion_solicitada",
    recurso,
    resultado: error ? "rechazo" : "exito",
    ip,
    userAgent,
    ocurridoEn: ahora,
  }).catch((errorAuditoria: unknown) => {
    console.error(
      "[auth/recuperar-clave] auditoria_acceso no disponible",
      errorAuditoria instanceof Error ? errorAuditoria.name : "desconocido",
    );
  });

  // La respuesta no revela si el correo existe ni si Auth pudo enviarlo.
  return redirigirConNoStore(AVISO_SOLICITUD);
};
