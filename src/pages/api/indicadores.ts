import type { APIRoute } from "astro";
import { leerParametrosUnicos, validarOrigenPeticion } from "@/lib/origen";
import { puedeVerIndicadores, validarConsultaIndicadores } from "@/lib/kpi/filtros";
import { calcularKpis } from "@/lib/kpi/indicadores";
import { cargarDatosKpi } from "@/lib/supabase/kpi";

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
  if (!puedeVerIndicadores(usuario.rol)) {
    return json(403, { error: "rol_no_autorizado" });
  }

  const parametros = leerParametrosUnicos(url.searchParams);
  if (!parametros) {
    return json(400, { error: "filtros_invalidos" });
  }
  const validacion = validarConsultaIndicadores(parametros);
  if (!validacion.ok) {
    return json(400, { error: "filtros_invalidos", campos: validacion.errores });
  }

  const carga = await cargarDatosKpi(locals.supabase, validacion.filtros);
  if (!carga.ok) {
    if (carga.limite) return json(422, { error: "periodo_demasiado_amplio" });
    return json(500, { error: "error_interno" });
  }

  return json(200, calcularKpis(carga.datos, validacion.filtros));
};
