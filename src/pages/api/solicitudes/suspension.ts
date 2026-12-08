import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerJsonAcotado, respuestaRechazoCuerpo } from "@/lib/cuerpo";
import { esquemaSuspension, revisarPiiSuspension, traducirErrorSuspension } from "@/lib/solicitud/suspension";
import { resumirHallazgosPii } from "@/lib/solicitud/pii";

const json = (status: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });
  if (!locals.user) return json(401, { error: "sesion_requerida" });
  if (locals.user.rol !== "operadora") return json(403, { error: "rol_no_autorizado" });

  const cuerpo = await leerJsonAcotado(request);
  if (!cuerpo.ok) return respuestaRechazoCuerpo(cuerpo);
  const entrada = cuerpo.entrada;
  const validado = esquemaSuspension.safeParse(entrada);
  if (!validado.success) return json(400, { error: "datos_invalidos" });
  const datos = validado.data;
  const hallazgos = revisarPiiSuspension(datos);
  if (hallazgos.length) return json(422, { error: "posible_pii", hallazgos: resumirHallazgosPii(hallazgos) });

  const { data, error } = await locals.supabase.rpc("suspender_solicitud", {
    p_solicitud_id: datos.solicitudId,
    p_motivo_id: datos.motivoSuspensionId,
    p_observacion: datos.observacion,
  });
  if (error) {
    const traducido = traducirErrorSuspension(error);
    return json(traducido.status, { error: traducido.codigo });
  }
  const fila: unknown = Array.isArray(data) ? data[0] : null;
  if (!fila || typeof fila !== "object" || !("estado" in fila) || typeof fila.estado !== "string") {
    return json(500, { error: "error_interno" });
  }
  return json(200, { estado: fila.estado });
};
