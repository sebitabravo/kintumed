// Alta de solicitud (CU-02, KIN-007): Zod compartido, bloqueo de PII y una sola llamada al RPC
// `registrar_solicitud`, que inserta solicitud + evento en la misma transacción (D-44).
import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { esquemaAltaSolicitud, puedeRegistrarSolicitud, revisarPiiAlta } from "@/lib/solicitud/alta";

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } });

// SQLSTATE esperados del RPC → HTTP. P0001 y las violaciones de CHECK/FK son datos inválidos; el resto
// es un fallo del servidor. 42501 es el `rol_no_autorizado` que vuelve a exigir la función.
const ESTADOS_RPC: Record<string, number> = {
  "42501": 403,
  P0001: 422,
  "23503": 422,
  "23514": 422,
};

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) {
    return json(403, { error: "origen_invalido" });
  }

  // El middleware ya exige sesión para /api/solicitudes; esto es la segunda mitad de la autorización
  // doble y cubre llamadas directas al handler.
  const usuario = locals.user;
  if (!usuario) {
    return json(401, { error: "sesion_requerida" });
  }
  if (!puedeRegistrarSolicitud(usuario.rol)) {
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

  const validado = esquemaAltaSolicitud.safeParse(entrada);
  if (!validado.success) {
    return json(400, { error: "datos_invalidos" });
  }
  const datos = validado.data;

  // Bloqueo estricto (D-42): un texto con apariencia de RUN/RUT o nombre no se guarda jamás.
  const hallazgos = revisarPiiAlta(datos);
  if (hallazgos.length > 0) {
    return json(422, { error: "posible_pii", hallazgos });
  }

  const { data, error } = await locals.supabase.rpc("registrar_solicitud", {
    p_clave_id: datos.claveId,
    p_via_ingreso_id: datos.viaIngresoId,
    p_servicio_origen_id: datos.servicioOrigenId,
    p_destino_solicitado_id: datos.destinoSolicitadoId,
    p_tipo_movil_req_id: datos.tipoMovilReqId,
    p_paciente_codigo: datos.pacienteCodigo,
    p_sala_cama_origen: datos.salaCamaOrigen ?? null,
    p_observaciones: datos.observaciones ?? null,
    p_requerimientos: datos.requerimientoIds,
  });

  if (error) {
    const estado = ESTADOS_RPC[error.code ?? ""] ?? 500;
    const codigo = estado === 403 ? "rol_no_autorizado" : estado === 422 ? "dato_invalido" : "error_interno";
    return json(estado, { error: codigo });
  }

  // La función devuelve TABLE (id, folio); PostgREST lo serializa como arreglo de una fila.
  const fila = (Array.isArray(data) ? data[0] : data) as { id?: unknown; folio?: unknown } | null;
  if (!fila || typeof fila.folio !== "number") {
    return json(500, { error: "error_interno" });
  }

  return json(201, { ok: true, id: fila.id, folio: fila.folio });
};
