// Evaluación de la solicitud (CU-03, CU-04, CU-06; KIN-010): Zod compartido, bloqueo de PII en la
// observación y una sola llamada a la RPC `evaluar_solicitud`, que aplica la transición y escribe el
// evento en la misma transacción (D-44, D-55). El middleware ya exige `operadora` en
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
  } catch (error) {
    // Sin mensaje crudo: SyntaxError puede citar fragmentos del cuerpo pedido (PII potencial).
    const causa = error instanceof SyntaxError ? "sintaxis_json" : error instanceof Error ? error.name : "desconocida";
    console.error("cuerpo_json_ilegible", { causa });
    return json(400, { error: "datos_invalidos" });
  }

  const validado = esquemaEvaluacion.safeParse(entrada);
  if (!validado.success) {
    return json(400, { error: "datos_invalidos" });
  }
  const datos = validado.data;

  // Bloqueo estricto (D-42): una observación con apariencia de RUN o nombre no se guarda jamás.
  const hallazgos = revisarPiiEvaluacion({
    observacion: datos.accion === "rechazar" ? datos.observacion : null,
  });
  if (hallazgos.length > 0) {
    return json(422, { error: "posible_pii", hallazgos });
  }

  const { data, error } = await locals.supabase.rpc("evaluar_solicitud", {
    p_solicitud_id: datos.solicitudId,
    p_accion: datos.accion,
    p_programada_para: datos.accion === "programar" ? datos.programadaPara : null,
    p_motivo_rechazo_id: datos.accion === "rechazar" ? datos.motivoRechazoId : null,
    p_observacion: datos.accion === "rechazar" ? (datos.observacion ?? null) : null,
    p_servicio_notificado: datos.accion === "rechazar" ? datos.servicioNotificado : null,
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
