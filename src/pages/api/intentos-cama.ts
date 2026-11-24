import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import {
  esquemaIntentoCama,
  puedeGestionarCama,
  revisarPiiIntento,
  traducirErrorCama,
} from "@/lib/cama/intento";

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

  let entrada: unknown;
  try {
    entrada = await request.json();
  } catch (error) {
    // Sin mensaje crudo: SyntaxError puede citar fragmentos del cuerpo pedido (PII potencial).
    const causa = error instanceof SyntaxError ? "sintaxis_json" : error instanceof Error ? error.name : "desconocida";
    console.error("cuerpo_json_ilegible", { causa });
    return json(400, { error: "datos_invalidos" });
  }

  const validado = esquemaIntentoCama.safeParse(entrada);
  if (!validado.success) {
    return json(400, { error: "datos_invalidos" });
  }
  const datos = validado.data;

  const hallazgos = revisarPiiIntento(datos);
  if (hallazgos.length > 0) {
    return json(422, { error: "posible_pii", hallazgos });
  }

  const { data, error } = await locals.supabase.rpc("registrar_intento_cama", {
    p_solicitud_id: datos.solicitudId,
    p_recinto_id: datos.recintoId,
    p_resultado: datos.resultado,
    p_receptor_cargo: datos.receptorCargo ?? null,
    p_servicio_sala_cama: datos.servicioSalaCama ?? null,
  });

  if (error) {
    const traducido = traducirErrorCama(error);
    return json(traducido.status, { error: traducido.codigo });
  }

  const fila = Array.isArray(data) ? data[0] : null;
  if (
    !fila ||
    typeof fila !== "object" ||
    typeof fila.intento_id !== "string" ||
    typeof fila.estado !== "string"
  ) {
    return json(500, { error: "error_interno" });
  }

  return json(201, { ok: true, intentoId: fila.intento_id, estado: fila.estado });
};
