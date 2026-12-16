import type { APIRoute } from "astro";
import { z } from "zod";
import { esquemaChecklist, puedeRegistrarHito, traducirErrorFat } from "@/lib/fat/fat";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerJsonAcotado, respuestaRechazoCuerpo } from "@/lib/cuerpo";

const esquemaId = z.uuid();
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const cambiarChecklist = (marcado: boolean): APIRoute => async ({ request, url, params, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });
  const usuario = locals.user;
  if (!usuario) return json(401, { error: "sesion_requerida" });
  if (!puedeRegistrarHito(usuario.rol)) return json(403, { error: "rol_no_autorizado" });

  const cuerpo = await leerJsonAcotado(request);
  if (!cuerpo.ok) return respuestaRechazoCuerpo(cuerpo);
  const entrada = cuerpo.entrada;
  const validado = esquemaChecklist.safeParse(entrada);
  const atencionId = esquemaId.safeParse(params.id);
  if (!validado.success || !atencionId.success || validado.data.marcado !== marcado) {
    return json(400, { error: "datos_invalidos" });
  }
  const datos = validado.data;
  const supabase = locals.supabase;

  const preparacion = datos.tipo === "preparacion";
  const catalogo = preparacion ? "preparacion_tipo" : "documento_tipo";
  const tabla = preparacion ? "preparacion_atencion" : "documento_atencion";
  const columna = preparacion ? "preparacion_tipo_id" : "documento_tipo_id";
  const [atencion, item] = await Promise.all([
    supabase.from("atencion_traslado").select("id").eq("id", atencionId.data).maybeSingle(),
    supabase.from(catalogo).select("id").eq("id", datos.itemId).maybeSingle(),
  ]);
  if (atencion.error) {
    const error = traducirErrorFat(atencion.error, "checklist");
    return json(error.status, { error: error.codigo });
  }
  if (!atencion.data) return json(404, { error: "atencion_no_encontrada" });
  if (item.error) {
    const error = traducirErrorFat(item.error, "checklist");
    return json(error.status, { error: error.codigo });
  }
  if (!item.data) return json(404, { error: "item_no_encontrado" });

  const cambio = marcado
    ? supabase.from(tabla).insert({ atencion_id: atencionId.data, [columna]: datos.itemId })
    : supabase.from(tabla).delete().eq("atencion_id", atencionId.data).eq(columna, datos.itemId);
  const { data, error } = await cambio.select("atencion_id");
  if (error) {
    const traducido = traducirErrorFat(error, "checklist");
    return json(traducido.status, { error: traducido.codigo });
  }
  if (!Array.isArray(data)) return json(500, { error: "error_interno" });
  // DELETE sin filas no dispara el trigger ni crea evento: no se informa como un cambio exitoso.
  if (data.length === 0) return json(409, { error: "checklist_sin_cambio" });
  return json(200, { ok: true, marcado });
};

export const POST = cambiarChecklist(true);
export const DELETE = cambiarChecklist(false);
