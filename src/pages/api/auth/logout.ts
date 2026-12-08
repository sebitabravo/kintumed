import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerFormularioAcotado } from "@/lib/cuerpo";
import { COOKIE_RECUPERACION } from "@/lib/supabase/sello-recuperacion";

/**
 * Endpoint de cierre de sesión (/api/auth/logout).
 *
 * Salvaguarda KIN-003 / KIN-044:
 * Mientras la decisión arquitectónica sobre la sincronización y la cola de eventos offline
 * esté pendiente (#50), el cierre de sesión debe ser estrictamente una acción explícita
 * y deliberada: solo POST y con `confirmar` explícito; sin él se muestra el aviso en /logout.
 *
 * Permitir el cierre de sesión mediante peticiones GET mutantes expondría el sistema a
 * logouts accidentales provocados por prefetching de navegadores, extensiones, indexadores o
 * ataques de tipo CSRF pasivos (e.g. embebidos en etiquetas <img> o <link>).
 * Dicho cierre involuntario podría interrumpir el estado de la PWA o provocar inconsistencias
 * en la trazabilidad de eventos offline aún no despachados hacia Supabase.
 */
export const POST: APIRoute = async (context) => {
  if (!validarOrigenPeticion(context.request, context.url)) {
    return context.redirect("/login?error=origen_invalido");
  }

  const cuerpo = await leerFormularioAcotado(context.request);
  if (!cuerpo.ok && cuerpo.codigo === "cuerpo_demasiado_grande") {
    return context.redirect("/login?error=cuerpo_demasiado_grande");
  }
  if (!cuerpo.ok || cuerpo.formulario.get("confirmar") !== "si") {
    return context.redirect("/logout");
  }

  await context.locals.supabase.auth.signOut({ scope: "local" });
  context.cookies.delete(COOKIE_RECUPERACION, { path: "/" });
  return context.redirect("/login");
};

/**
 * Handler GET no mutante: rechaza la petición con HTTP 405 Method Not Allowed
 * y cabecera Allow: POST, garantizando que jamás se invoque signOut() de forma pasiva.
 */
export const GET: APIRoute = async () => {
  return new Response(
    JSON.stringify({
      error: "Método no permitido. El cierre de sesión requiere POST explícito.",
    }),
    {
      status: 405,
      headers: {
        Allow: "POST",
        "Content-Type": "application/json",
      },
    },
  );
};
