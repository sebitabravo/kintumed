// Suspensión por cupo (SP 1.3, D-48): solo gestor_cama, desde en_gestion_cama y con al menos un intento.
// La función de BD vuelve a validar todo (D-44); el endpoint solo valida la entrada y traduce la respuesta.
import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerJsonAcotado, respuestaRechazoCuerpo } from "@/lib/cuerpo";
import { esquemaSuspensionCupo, puedeGestionarCama, traducirErrorCama } from "@/lib/cama/intento";

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } });

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) {
    return json(403, { error: "origen_invalido" });
  }

  const usuario = locals.user;
  if (!usuario) {
    return json(401, { error: "sesion_requerida" });
  }
  if (!puedeGestionarCama(usuario.rol)) {
    return json(403, { error: "rol_no_autorizado" });
  }

  const cuerpo = await leerJsonAcotado(request);
  if (!cuerpo.ok) return respuestaRechazoCuerpo(cuerpo);
  const entrada = cuerpo.entrada;

  const validado = esquemaSuspensionCupo.safeParse(entrada);
  if (!validado.success) {
    return json(400, { error: "datos_invalidos" });
  }

  const { data, error } = await locals.supabase.rpc("suspender_solicitud_por_cupo", {
    p_solicitud_id: validado.data.solicitudId,
  });

  if (error) {
    const traducido = traducirErrorCama(error);
    return json(traducido.status, { error: traducido.codigo });
  }

  const fila = Array.isArray(data) ? data[0] : null;
  if (!fila || typeof fila !== "object" || typeof fila.estado !== "string") {
    return json(500, { error: "error_interno" });
  }

  return json(201, { ok: true, estado: fila.estado });
};
