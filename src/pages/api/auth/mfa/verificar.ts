import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerFormularioAcotado } from "@/lib/cuerpo";
import { SIN_MFA, segundoFactorPendiente } from "@/lib/mfa/aal";
import { claveSegundoFactor, esquemaCodigoSegundoFactor } from "@/lib/mfa/codigo";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { confirmarExitoLogin, reservarIntentoLogin } from "@/lib/supabase/bloqueo";
import { direccionCliente } from "@/lib/supabase/auditoria";
import { auditarSegundoFactor, authNoDisponible, leerClaveHmacAuditoria } from "@/lib/supabase/mfa";
import { COOKIE_RECUPERACION, validarSelloRecuperacion } from "@/lib/supabase/sello-recuperacion";
import { obtenerRutaInicioPorRol } from "@/middleware";

const MAX_BYTES_CODIGO = 4 * 1024;

// Segundo paso del login (ASVS V4.3.1). Comparte la vía de bloqueo del login con un contador propio por usuario.
export const POST: APIRoute = async (context) => {
  const { request, url, locals } = context;
  const volver = (codigo: string) => context.redirect(`/login/mfa?error=${codigo}`);

  if (!validarOrigenPeticion(request, url)) return volver("origen_invalido");

  const cuerpo = await leerFormularioAcotado(request, { maximoBytes: MAX_BYTES_CODIGO });
  if (!cuerpo.ok) {
    return volver(cuerpo.codigo === "cuerpo_demasiado_grande" ? "cuerpo_demasiado_grande" : "codigo_invalido");
  }
  const datos = esquemaCodigoSegundoFactor.safeParse({ codigo: cuerpo.formulario.get("codigo") });
  if (!datos.success) return volver("codigo_invalido");

  const usuario = locals.user;
  if (!usuario) return context.redirect("/login");

  const enRecuperacion = Boolean(locals.sesionRecuperacion) ||
    validarSelloRecuperacion(context.cookies?.get(COOKIE_RECUPERACION)?.value, usuario.id);
  const destinoFinal = enRecuperacion ? "/cuenta/clave?recuperacion=1" : obtenerRutaInicioPorRol(usuario.rol);

  if (!segundoFactorPendiente(locals.mfa ?? SIN_MFA)) return context.redirect(destinoFinal);

  const claveHmac = leerClaveHmacAuditoria();
  if (!claveHmac) return volver("servicio_no_disponible");

  const contexto = { ip: direccionCliente(context), userAgent: request.headers.get("user-agent") };
  const recurso = claveSegundoFactor(usuario.id, claveHmac);
  let admin;
  try {
    admin = crearClienteAdmin();
    if (!(await reservarIntentoLogin(admin, recurso, new Date()))) {
      await auditarSegundoFactor(admin, { usuario, accion: "mfa_verificar", resultado: "rechazo", contexto });
      return volver("bloqueo_temporal");
    }
  } catch (error) {
    console.error("[auth/mfa] bloqueo no disponible", error);
    return volver("servicio_no_disponible");
  }

  const { data: factores, error: errorFactores } = await locals.supabase.auth.mfa.listFactors();
  const factoresVerificados = (factores?.totp ?? []).filter((candidato) => candidato.status === "verified");
  if (errorFactores || factoresVerificados.length === 0) return volver("servicio_no_disponible");

  // Si la cuenta está rotando factores TOTP, acepta el código de cualquiera de sus factores verificados.
  let ultimoError: { status?: number } | null = null;
  let verificado = false;
  for (const factor of factoresVerificados) {
    const { error } = await locals.supabase.auth.mfa.challengeAndVerify({
      factorId: factor.id,
      code: datos.data.codigo,
    });
    if (!error) {
      verificado = true;
      break;
    }
    ultimoError = error;
    if (authNoDisponible(error)) break;
  }

  if (!verificado) {
    const auditado = await auditarSegundoFactor(admin, { usuario, accion: "mfa_verificar", resultado: "rechazo", contexto });
    return volver(!auditado || authNoDisponible(ultimoError) ? "servicio_no_disponible" : "codigo_invalido");
  }

  const auditado = await auditarSegundoFactor(admin, { usuario, accion: "mfa_verificar", resultado: "exito", contexto });
  if (!auditado) {
    await locals.supabase.auth.signOut({ scope: "local" });
    return volver("servicio_no_disponible");
  }
  try {
    await confirmarExitoLogin(admin, recurso);
  } catch (error) {
    console.error("[auth/mfa] no se pudo confirmar el éxito del segundo factor", error);
    await locals.supabase.auth.signOut({ scope: "local" });
    return volver("servicio_no_disponible");
  }
  return context.redirect(destinoFinal);
};
