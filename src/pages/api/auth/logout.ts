import type { APIRoute } from "astro";
import { AVISO_CIERRE_SESION } from "@/lib/auth";
import { validarOrigenPeticion } from "@/lib/origen";

async function confirmoCierre(request: Request, esJsonBody: boolean): Promise<boolean> {
  try {
    if (esJsonBody) {
      const body = await request.json();
      return body?.confirmar === true;
    }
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
  const contentType = context.request.headers.get("content-type") ?? "";
  const accept = context.request.headers.get("accept") ?? "";
  const esJsonBody = contentType.includes("application/json");
  const esJson = esJsonBody || accept.includes("application/json");

  if (!validarOrigenPeticion(context.request, context.url)) {
    if (esJson) {
      return new Response(JSON.stringify({ error: "Origen no permitido (posible intento CSRF)" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }
    return context.redirect("/login?error=origen_invalido");
  }

  if (!(await confirmoCierre(context.request, esJsonBody))) {
    if (esJson) {
      return new Response(JSON.stringify({ requiereConfirmacion: true, aviso: AVISO_CIERRE_SESION }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      });
    }
    return context.redirect("/logout");
  }

  await context.locals.supabase.auth.signOut({ scope: "local" });

  if (esJson) {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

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
