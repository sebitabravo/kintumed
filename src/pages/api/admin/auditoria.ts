// Lectura paginada de la auditoría de accesos (KIN-029, RF-17, CU-15). Endpoint Zod delgado; el
// cliente de `locals.supabase` lleva el JWT del usuario, nunca service_role: la RLS de
// auditoria_acceso revalida el rol en la base.
import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { cargarAuditoria, puedeVerAuditoria, validarConsultaAuditoria } from "@/lib/supabase/auditoria";

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      Pragma: "no-cache",
    },
  });

export const GET: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) {
    return json(403, { error: "origen_invalido" });
  }

  const usuario = locals.user;
  if (!usuario) {
    return json(401, { error: "sesion_requerida" });
  }
  if (!puedeVerAuditoria(usuario.rol)) {
    return json(403, { error: "rol_no_autorizado" });
  }

  const parametros = Object.fromEntries(
    [...url.searchParams].filter(([, valor]) => valor.trim() !== ""),
  );
  const validacion = validarConsultaAuditoria(parametros);
  if (!validacion.ok) {
    return json(400, { error: "filtros_invalidos", campos: validacion.errores });
  }

  const resultado = await cargarAuditoria(locals.supabase, validacion.filtros);
  if (!resultado.ok) {
    return json(500, { error: "error_interno" });
  }

  return json(200, {
    filas: resultado.filas,
    total: resultado.total,
    pagina: validacion.filtros.pagina,
    tamanoPagina: validacion.filtros.tamano,
    paginas: Math.max(1, Math.ceil(resultado.total / validacion.filtros.tamano)),
  });
};
