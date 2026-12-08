import type { APIRoute } from "astro";
import { esquemaNuevaClave } from "@/lib/clave/recuperacion";
import { fijarMarcaCambioClave } from "@/lib/clave/exigencia";
import { SIN_MFA, segundoFactorPendiente } from "@/lib/mfa/aal";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerFormularioAcotado } from "@/lib/cuerpo";
import { direccionCliente, registrarAcceso } from "@/lib/supabase/auditoria";
import { COOKIE_RECUPERACION, validarSelloRecuperacion } from "@/lib/supabase/sello-recuperacion";
import { crearClienteAdmin } from "@/lib/supabase/admin";

const PAGINA_CAMBIO = "/cuenta/clave";
const avisar = (codigo: string) => new Response(null, {
  status: 303,
  headers: { Location: `${PAGINA_CAMBIO}?aviso=${encodeURIComponent(codigo)}` },
});

const CODIGOS_AVISO = new Set([
  "clave_corta",
  "clave_larga",
  "confirmacion_distinta",
  "clave_debil",
  "clave_igual_anterior",
]);

export const POST: APIRoute = async (context) => {
  if (!validarOrigenPeticion(context.request, context.url)) return new Response(null, { status: 403 });
  const usuario = context.locals.user;
  if (!usuario) return new Response(null, { status: 401 });
  if (segundoFactorPendiente(context.locals.mfa ?? SIN_MFA)) return new Response(null, { status: 403 });

  const sello = context.cookies.get(COOKIE_RECUPERACION)?.value;
  if (!validarSelloRecuperacion(sello, usuario.id)) return new Response(null, { status: 403 });

  const lectura = await leerFormularioAcotado(context.request, { maximoBytes: 4 * 1024 });
  if (!lectura.ok) return avisar(lectura.codigo);
  const validado = esquemaNuevaClave.safeParse(Object.fromEntries(lectura.formulario));
  if (!validado.success) {
    const codigo = validado.error.issues[0]?.message ?? "datos_invalidos";
    return avisar(CODIGOS_AVISO.has(codigo) ? codigo : "datos_invalidos");
  }

  const { error } = await context.locals.supabase.auth.updateUser({ password: validado.data.claveNueva });
  if (error) {
    if (error.code === "insufficient_aal") {
      return new Response(null, { status: 303, headers: { Location: "/login/mfa" } });
    }
    const codigo = error.code === "weak_password" ? "clave_debil"
      : error.code === "same_password" ? "clave_igual_anterior"
      : "error_interno";
    return avisar(codigo);
  }

  let registroCompleto = true;
  try {
    const admin = crearClienteAdmin();
    const { data, error: lecturaError } = await admin.auth.admin.getUserById(usuario.id);
    if (lecturaError || !data.user) throw new Error("auth_user_no_disponible");
    const { error: marcaError } = await admin.auth.admin.updateUserById(usuario.id, {
      app_metadata: fijarMarcaCambioClave(data.user.app_metadata, false),
    });
    if (marcaError) throw new Error("auth_marca_no_actualizada");

    await registrarAcceso(admin, {
      usuarioId: usuario.id,
      accion: "usuario_clave_restablecida",
      recurso: `usuario:${usuario.id}`,
      resultado: "exito",
      ip: direccionCliente(context),
      userAgent: context.request.headers.get("user-agent"),
      ocurridoEn: new Date(),
    });
  } catch (error) {
    console.error(
      "[auth/recuperacion] no se pudo cerrar la recuperación",
      error instanceof Error ? error.name : "desconocido",
    );
    registroCompleto = false;
  }

  try {
    const { error: cierreError } = await context.locals.supabase.auth.signOut({ scope: "global" });
    if (cierreError) throw cierreError;
  } catch (error) {
    console.error(
      "[auth/recuperacion] no se confirmó el cierre global de sesiones",
      error instanceof Error ? error.name : "desconocido",
    );
    try {
      const { error: cierreLocalError } = await context.locals.supabase.auth.signOut({ scope: "local" });
      if (cierreLocalError) throw cierreLocalError;
    } catch (errorLocal) {
      console.error(
        "[auth/recuperacion] no se pudo cerrar la sesión local",
        errorLocal instanceof Error ? errorLocal.name : "desconocido",
      );
    }
    context.cookies.delete(COOKIE_RECUPERACION, { path: "/" });
    return new Response(null, {
      status: 303,
      headers: { Location: "/recuperar-clave?aviso=sesiones_no_revocadas" },
    });
  }

  context.cookies.delete(COOKIE_RECUPERACION, { path: "/" });
  if (!registroCompleto) {
    return new Response(null, {
      status: 303,
      headers: { Location: "/recuperar-clave?aviso=cambio_actualizado_incompleto" },
    });
  }
  return new Response(null, { status: 303, headers: { Location: "/login?aviso=clave_restablecida" } });
};
