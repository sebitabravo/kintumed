import type { APIRoute } from "astro";
import { z } from "zod";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerFormularioAcotado } from "@/lib/cuerpo";
import { SIN_MFA, segundoFactorPendiente } from "@/lib/mfa/aal";
import { esquemaCodigoSegundoFactor } from "@/lib/mfa/codigo";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { direccionCliente } from "@/lib/supabase/auditoria";
import { auditarSegundoFactor, authNoDisponible } from "@/lib/supabase/mfa";

const esquemaAlta = esquemaCodigoSegundoFactor.extend({ factorId: z.uuid() });

// Segundo paso del alta: el primer código verifica el factor. Con él, Auth emite la sesión aal2.
export const POST: APIRoute = async (context) => {
  const { request, url, locals } = context;
  const volver = (codigo: string) => context.redirect(`/cuenta/mfa?error=${codigo}`);

  if (!validarOrigenPeticion(request, url)) return volver("origen_invalido");
  const usuario = locals.user;
  if (!usuario) return context.redirect("/login");
  if (segundoFactorPendiente(locals.mfa ?? SIN_MFA)) return context.redirect("/login/mfa");

  const cuerpo = await leerFormularioAcotado(request, { maximoBytes: 4 * 1024 });
  if (!cuerpo.ok) return volver("datos_invalidos");
  const datos = esquemaAlta.safeParse({
    factorId: cuerpo.formulario.get("factorId"),
    codigo: cuerpo.formulario.get("codigo"),
  });
  if (!datos.success) return volver("datos_invalidos");

  const contexto = { ip: direccionCliente(context), userAgent: request.headers.get("user-agent") };
  try {
    const { error } = await locals.supabase.auth.mfa.challengeAndVerify({
      factorId: datos.data.factorId,
      code: datos.data.codigo,
    });
    const admin = crearClienteAdmin();
    if (error) {
      const auditado = await auditarSegundoFactor(admin, { usuario, accion: "mfa_alta", resultado: "rechazo", contexto });
      return volver(!auditado || authNoDisponible(error) ? "servicio_no_disponible" : "codigo_invalido");
    }

    // Si el factor ya quedó verificado pero la auditoría falla, se informa el error: el alta no se revierte.
    const auditado = await auditarSegundoFactor(admin, { usuario, accion: "mfa_alta", resultado: "exito", contexto });
    return context.redirect(auditado ? "/cuenta/mfa?estado=activada" : "/cuenta/mfa?error=servicio_no_disponible");
  } catch (error) {
    console.error("[auth/mfa/confirmar-alta] error de infraestructura", error instanceof Error ? error.name : "desconocido");
    return volver("servicio_no_disponible");
  }
};
