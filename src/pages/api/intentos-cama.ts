import type { APIRoute } from "astro";
import { registrarIntentoCama } from "@/actions/registrar-intento-cama";
import { validarOrigenPeticion } from "@/lib/origen";
import { esquemaIntentoCama, puedeGestionarCama } from "@/lib/cama/intento";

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

  const resultado = await registrarIntentoCama(validado.data, locals.supabase);
  if (!resultado.ok) {
    return json(resultado.estado, { error: resultado.codigo, hallazgos: resultado.hallazgos });
  }
  return json(201, { ok: true, intentoId: resultado.intentoId, estado: resultado.estado });
};
