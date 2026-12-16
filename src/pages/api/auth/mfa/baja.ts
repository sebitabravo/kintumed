import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerFormularioAcotado } from "@/lib/cuerpo";
import { SIN_MFA, esUltimoFactorAdmin, segundoFactorPendiente } from "@/lib/mfa/aal";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { direccionCliente } from "@/lib/supabase/auditoria";
import { auditarSegundoFactor } from "@/lib/supabase/mfa";

// Quitar un factor exige aal2: la compuerta del middleware ya lo impone y aquí se revisa de nuevo.
export const POST: APIRoute = async (context) => {
  const { request, url, locals } = context;
  const volver = (codigo: string) => context.redirect(`/cuenta/mfa?error=${codigo}`);

  if (!validarOrigenPeticion(request, url)) return volver("origen_invalido");
  const usuario = locals.user;
  if (!usuario) return context.redirect("/login");
  if (segundoFactorPendiente(locals.mfa ?? SIN_MFA)) return context.redirect("/login/mfa");

  const cuerpo = await leerFormularioAcotado(request, { maximoBytes: 4 * 1024 });
  const valor = cuerpo.ok ? cuerpo.formulario.get("factorId") : null;
  const factorId = typeof valor === "string" ? valor : null;

  try {
    const { data: factores, error: errorFactores } = await locals.supabase.auth.mfa.listFactors();
    if (errorFactores || !factores) return volver("servicio_no_disponible");
    const verificados = factores.totp.filter((factor) => factor.status === "verified");
    if (!factorId || !verificados.some((factor) => factor.id === factorId)) return volver("factor_no_encontrado");
    if (esUltimoFactorAdmin(usuario.rol, verificados.length)) return volver("ultimo_factor_admin");

    const contexto = { ip: direccionCliente(context), userAgent: request.headers.get("user-agent") };
    const admin = crearClienteAdmin();
    const { error } = await locals.supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      await auditarSegundoFactor(admin, { usuario, accion: "mfa_baja", resultado: "rechazo", contexto });
      return volver("servicio_no_disponible");
    }

    // Sin refresco, la sesión conserva el claim aal2 hasta su próxima renovación.
    await locals.supabase.auth.refreshSession().catch(() => undefined);
    const auditado = await auditarSegundoFactor(admin, { usuario, accion: "mfa_baja", resultado: "exito", contexto });
    return context.redirect(auditado ? "/cuenta/mfa?estado=quitada" : "/cuenta/mfa?error=servicio_no_disponible");
  } catch (error) {
    console.error("[auth/mfa/baja] error de infraestructura", error instanceof Error ? error.name : "desconocido");
    return volver("servicio_no_disponible");
  }
};
