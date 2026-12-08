import type { APIRoute } from "astro";
import { esquemaConfirmacionRecuperacion, esquemaSolicitudRecuperacion } from "@/lib/clave/recuperacion";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerFormularioAcotado } from "@/lib/cuerpo";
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

function crearUrlRedireccion(url: URL): string {
  const origen = ORIGENES_LOCALES_RECUPERACION.has(url.origin)
    ? ORIGEN_RECUPERACION_LOCAL
    : ORIGEN_RECUPERACION_PRODUCCION;
  return new URL("/auth/recuperacion", origen).toString();
}

function redirigirRecuperacion(destino: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      Location: destino,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export const POST: APIRoute = async (context) => {
  if (!validarOrigenPeticion(context.request, context.url)) return new Response(null, { status: 403 });

  const lectura = await leerFormularioAcotado(context.request, { maximoBytes: 4 * 1024 });
  if (!lectura.ok) return context.redirect(AVISO_DATOS);

  const formulario = Object.fromEntries(lectura.formulario);
  if (Object.hasOwn(formulario, "accion")) {
    const confirmacion = esquemaConfirmacionRecuperacion.safeParse(formulario);
    if (!confirmacion.success) return redirigirRecuperacion(AVISO_ENLACE);

    try {
      const { data, error } = await context.locals.supabase.auth.verifyOtp({
        token_hash: confirmacion.data.token_hash,
        type: "recovery",
      });
      if (error || !data.user) return redirigirRecuperacion(AVISO_ENLACE);

      const expiraEn = Date.now() + DURACION_RECUPERACION_MS;
      context.cookies.set(COOKIE_RECUPERACION, crearSelloRecuperacion(data.user.id, expiraEn), {
        httpOnly: true,
        secure: esProduccion(),
        sameSite: "strict",
        path: "/",
        maxAge: Math.floor(DURACION_RECUPERACION_MS / 1000),
      });
      return redirigirRecuperacion(PAGINA_CAMBIO_CLAVE);
    } catch (error) {
      console.error("[auth/recuperacion] enlace no válido", error instanceof Error ? error.name : "desconocido");
      return redirigirRecuperacion(AVISO_ENLACE);
    }
  }

  const validado = esquemaSolicitudRecuperacion.safeParse(formulario);
  if (!validado.success) return context.redirect(AVISO_DATOS);

  const redirectTo = crearUrlRedireccion(context.url);
  const { error } = await context.locals.supabase.auth.resetPasswordForEmail(validado.data.email, { redirectTo })
    .catch((causa: unknown) => {
      console.error("[auth/recuperar-clave] solicitud fallida", causa instanceof Error ? causa.name : "desconocida");
      return { data: {}, error: { code: "auth_no_disponible" } };
    });
  if (error) console.error("[auth/recuperar-clave] solicitud fallida", error.code ?? "desconocida");

  // La respuesta no revela si el correo existe ni si Auth pudo enviarlo.
  return context.redirect(AVISO_SOLICITUD);
};
