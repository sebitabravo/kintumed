// Lectura de la bandeja (KIN-011, CU-08): Zod compartido, roles y RLS. No escribe ni audita;
// el cliente de `locals.supabase` lleva el JWT del usuario, nunca service_role.
import type { APIRoute } from "astro";
import { leerParametrosUnicos, validarOrigenPeticion } from "@/lib/origen";
import {
  paginasBandeja,
  puedeVerBandeja,
  TAMANO_PAGINA,
  validarConsultaBandeja,
} from "@/lib/solicitud/bandeja";
import { cargarBandeja, cargarClaves } from "@/lib/supabase/bandeja";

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
  if (!puedeVerBandeja(usuario.rol)) {
    return json(403, { error: "rol_no_autorizado" });
  }

  const parametros = leerParametrosUnicos(url.searchParams);
  if (!parametros) {
    return json(400, { error: "filtros_invalidos" });
  }
  const validacion = validarConsultaBandeja(parametros, usuario.rol);
  if (!validacion.ok) {
    return json(400, { error: "filtros_invalidos", campos: validacion.errores });
  }

  const claves = await cargarClaves(locals.supabase);
  if (claves === null) {
    return json(500, { error: "error_interno" });
  }

  const resultado = await cargarBandeja(locals.supabase, validacion.filtros, claves, {
    conSuspensiones: usuario.rol === "operadora",
  });
  if (!resultado.ok) {
    return json(500, { error: "error_interno" });
  }

  return json(200, {
    filas: resultado.filas,
    total: resultado.total,
    pagina: validacion.filtros.pagina,
    tamanoPagina: TAMANO_PAGINA,
    paginas: paginasBandeja(resultado.total),
    suspensiones: resultado.suspensiones,
  });
};
