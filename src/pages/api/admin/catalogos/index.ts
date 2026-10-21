// Alta de elemento de catálogo desde /admin/catalogos (CU-14). El servicio revalida al admin vigente en BD.
import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { esCatalogoAdministrable } from "@/lib/admin/catalogos";
import { agregarElementoCatalogo } from "@/lib/admin/servicio-catalogos";
import { leerFormulario, redirigirAdmin } from "@/lib/admin/respuesta";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoAdminCatalogos } from "@/lib/supabase/admin-catalogos";

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return new Response(null, { status: 403 });
  if (!locals.user) return new Response(null, { status: 303, headers: { Location: "/login" } });

  let formulario: Record<string, string>;
  try {
    formulario = await leerFormulario(request);
  } catch {
    return redirigirAdmin(url, "/admin/catalogos", { aviso: "datos_invalidos" });
  }
  const { catalogo = "", ...campos } = formulario;
  if (!esCatalogoAdministrable(catalogo)) {
    return redirigirAdmin(url, "/admin/catalogos", { aviso: "datos_invalidos" });
  }

  try {
    const resultado = await agregarElementoCatalogo(
      crearPuertoAdminCatalogos(crearClienteAdmin()),
      locals.user.id,
      catalogo,
      campos,
    );
    return redirigirAdmin(url, "/admin/catalogos", {
      catalogo,
      aviso: resultado.ok ? "elemento_agregado" : resultado.codigo,
    });
  } catch {
    return redirigirAdmin(url, "/admin/catalogos", { catalogo, aviso: "error_interno" });
  }
};
