// Alta de elemento de catálogo desde /admin/catalogos (CU-14). El servicio revalida al admin vigente en BD.
import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { esCatalogoAdministrable } from "@/lib/admin/catalogos";
import { agregarElementoCatalogo } from "@/lib/admin/servicio-catalogos";
import { exigirAdminConMfa, leerFormulario, redirigirAdmin } from "@/lib/admin/respuesta";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoAdminCatalogos } from "@/lib/supabase/admin-catalogos";

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return new Response(null, { status: 403 });
  const autorizado = exigirAdminConMfa(locals);
  if (!autorizado.ok) return autorizado.respuesta;
  const usuario = autorizado.usuario;

  const lectura = await leerFormulario(request);
  if (!lectura.ok) return redirigirAdmin(url, "/admin/catalogos", { aviso: lectura.codigo });
  const formulario = lectura.datos;
  const { catalogo = "", ...campos } = formulario;
  if (!esCatalogoAdministrable(catalogo)) {
    return redirigirAdmin(url, "/admin/catalogos", { aviso: "datos_invalidos" });
  }

  try {
    const resultado = await agregarElementoCatalogo(
      crearPuertoAdminCatalogos(crearClienteAdmin()),
      usuario.id,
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
