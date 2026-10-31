import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";

async function confirmoCierre(request: Request): Promise<boolean> {
  try {
    const formData = await request.formData();
    return formData.get("confirmar") === "si";
  } catch {
    return false;
  }
}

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

  if (!(await confirmoCierre(context.request))) {
    return context.redirect("/logout");
  }

  await context.locals.supabase.auth.signOut({ scope: "local" });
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
