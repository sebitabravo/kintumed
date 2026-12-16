import type { APIRoute } from "astro";
import { esquemaRegistroHito, puedeRegistrarHito, traducirErrorFat } from "@/lib/fat/fat";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerJsonAcotado, respuestaRechazoCuerpo } from "@/lib/cuerpo";
import { horaDispositivoAdmisible } from "@/lib/sync/hora-dispositivo";

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const POST: APIRoute = async ({ request, url, params, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });
  const usuario = locals.user;
  if (!usuario) return json(401, { error: "sesion_requerida" });
  if (!puedeRegistrarHito(usuario.rol)) return json(403, { error: "rol_no_autorizado" });

  const cuerpo = await leerJsonAcotado(request);
  if (!cuerpo.ok) return respuestaRechazoCuerpo(cuerpo);
  const entrada = cuerpo.entrada;
  const validado = esquemaRegistroHito.safeParse(entrada);
  const atencionId = esquemaRegistroHito.shape.id.safeParse(params.id);
  if (!validado.success || !atencionId.success) return json(400, { error: "datos_invalidos" });
  const datos = validado.data;
  if (!horaDispositivoAdmisible(datos.ocurridoEn, Date.now())) return json(422, { error: "hora_fuera_de_rango" });
  const supabase = locals.supabase;

  const [atencion, tipo] = await Promise.all([
    supabase.from("atencion_traslado").select("id").eq("id", atencionId.data).maybeSingle(),
    supabase.from("tipo_hito").select("id").eq("codigo", datos.tipoHito).maybeSingle(),
  ]);
  if (atencion.error) {
    const error = traducirErrorFat(atencion.error, "hito");
    return json(error.status, { error: error.codigo });
  }
  if (!atencion.data) return json(404, { error: "atencion_no_encontrada" });
  if (tipo.error) {
    const error = traducirErrorFat(tipo.error, "hito");
    return json(error.status, { error: error.codigo });
  }
  if (!tipo.data) return json(404, { error: "tipo_hito_no_encontrado" });

  // D-83: el trigger valida y genera el evento; el UUID y la hora del hito pertenecen al dispositivo.
  const { data, error } = await supabase.from("hito_atencion").insert({
    id: datos.id,
    atencion_id: atencionId.data,
    tipo_hito_id: tipo.data.id,
    ocurrido_en: datos.ocurridoEn,
    registrado_por: usuario.id,
  }).select("id, ocurrido_en").single();
  if (error) {
    const traducido = traducirErrorFat(error, "hito");
    return json(traducido.status, { error: traducido.codigo });
  }
  if (typeof data?.id !== "string" || typeof data?.ocurrido_en !== "string") {
    return json(500, { error: "error_interno" });
  }
  return json(201, { ok: true, hito: { id: data.id, tipoHito: datos.tipoHito, ocurridoEn: data.ocurrido_en } });
};
