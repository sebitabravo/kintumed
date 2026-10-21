// Desactivar o reactivar un elemento de catálogo (CU-14). Nunca borra: el histórico se conserva.
import type { APIRoute } from "astro";
import { z } from "zod";
import { validarOrigenPeticion } from "@/lib/origen";
import { esCatalogoAdministrable } from "@/lib/admin/catalogos";
import { cambiarVigenciaElemento } from "@/lib/admin/servicio-catalogos";
import { leerFormulario, redirigirAdmin } from "@/lib/admin/respuesta";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoAdminCatalogos } from "@/lib/supabase/admin-catalogos";

const esquemaId = z.coerce.number().int().min(1).max(32767);

export const POST: APIRoute = async ({ request, url, locals, params }) => {
  if (!validarOrigenPeticion(request, url)) return new Response(null, { status: 403 });
  if (!locals.user) return new Response(null, { status: 303, headers: { Location: "/login" } });

  const catalogo = params.catalogo ?? "";
  const id = esquemaId.safeParse(params.id);
  if (!esCatalogoAdministrable(catalogo) || !id.success) {
    return redirigirAdmin(url, "/admin/catalogos", { aviso: "datos_invalidos" });
  }

  let formulario: Record<string, string>;
  try {
    formulario = await leerFormulario(request);
  } catch {
    return redirigirAdmin(url, "/admin/catalogos", { catalogo, aviso: "datos_invalidos" });
  }
  if (formulario.vigente !== "true" && formulario.vigente !== "false") {
    return redirigirAdmin(url, "/admin/catalogos", { catalogo, aviso: "datos_invalidos" });
  }

  try {
    const resultado = await cambiarVigenciaElemento(
      crearPuertoAdminCatalogos(crearClienteAdmin()),
      locals.user.id,
      catalogo,
      id.data,
      formulario.vigente === "true",
    );
    return redirigirAdmin(url, "/admin/catalogos", {
      catalogo,
      aviso: resultado.ok ? "vigencia_guardada" : resultado.codigo,
    });
  } catch {
    return redirigirAdmin(url, "/admin/catalogos", { catalogo, aviso: "error_interno" });
  }
};
