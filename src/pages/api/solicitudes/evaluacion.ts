// Evaluación de la solicitud (CU-03, CU-04, CU-06; KIN-010): Zod compartido, bloqueo de PII en el
// motivo y una sola llamada a la RPC `evaluar_solicitud`, que aplica la transición y escribe el
// evento en la misma transacción (D-44, D-49). El middleware ya exige `operadora` en
// `/api/solicitudes`; esto es la segunda mitad de la autorización doble.
import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import {
  puedeEvaluarSolicitud,
  revisarPiiEvaluacion,
  esquemaEvaluacion,
  traducirErrorEvaluacion,
} from "@/lib/solicitud/evaluacion";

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
  if (!puedeEvaluarSolicitud(usuario.rol)) {
    return json(403, { error: "rol_no_autorizado" });
  }

  let entrada: unknown;
  try {
    entrada = await request.json();
  } catch {
    return json(400, { error: "datos_invalidos" });
  }

  const validado = esquemaEvaluacion.safeParse(entrada);
  if (!validado.success) {
    return json(400, { error: "datos_invalidos" });
  }
  const datos = validado.data;

  // Bloqueo estricto (D-42): un motivo con apariencia de RUN o nombre no se guarda jamás.
  const hallazgos = revisarPiiEvaluacion({ motivo: datos.accion === "rechazar" ? datos.motivo : null });
  if (hallazgos.length > 0) {
    return json(422, { error: "posible_pii", hallazgos });
  }

  const { data, error } = await locals.supabase.rpc("evaluar_solicitud", {
    p_solicitud_id: datos.solicitudId,
    p_accion: datos.accion,
    p_programada_para: datos.accion === "programar" ? datos.programadaPara : null,
    p_motivo: datos.accion === "rechazar" ? datos.motivo : null,
  });

  if (error) {
    const traducido = traducirErrorEvaluacion(error);
    return json(traducido.status, { error: traducido.codigo });
  }

  // La función devuelve TABLE (estado); PostgREST lo serializa como arreglo de una fila.
  const fila = Array.isArray(data) ? data[0] : null;
  if (!fila || typeof fila !== "object" || typeof (fila as { estado?: unknown }).estado !== "string") {
    return json(500, { error: "error_interno" });
  }

  return json(201, { ok: true, estado: (fila as { estado: string }).estado });
};