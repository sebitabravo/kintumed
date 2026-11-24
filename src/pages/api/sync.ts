import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import {
  esquemaRespuestaSync,
  evaluarEntradaSync,
  traducirErrorSync,
} from "@/lib/sync/protocolo";

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });

  const usuario = locals.user;
  if (!usuario) return json(401, { error: "sesion_requerida" });

  let entrada: unknown;
  try {
    entrada = await request.json();
  } catch (error) {
    // Sin mensaje crudo: SyntaxError puede citar fragmentos del cuerpo pedido (PII potencial).
    const causa = error instanceof SyntaxError ? "sintaxis_json" : error instanceof Error ? error.name : "desconocida";
    console.error("cuerpo_json_ilegible", { causa });
    return json(400, { error: "datos_invalidos" });
  }

  const evaluado = evaluarEntradaSync(entrada, usuario);
  if (!evaluado.ok) return json(evaluado.status, { error: evaluado.codigo });

  const { data, error } = await locals.supabase.rpc("sincronizar_eventos", {
    p_eventos: evaluado.eventos,
  });
  if (error) {
    const traducido = traducirErrorSync(error);
    if (traducido.status === 500) {
      console.error("error_interno_sync", { code: error.code, message: error.message });
    }
    return json(traducido.status, { error: traducido.codigo });
  }

  const respuestaValidada = esquemaRespuestaSync.safeParse(data);
  if (!respuestaValidada.success) {
    console.error("respuesta_rpc_invalida", {
      issues: respuestaValidada.error.issues.map(({ code, path }) => ({ code, path })),
    });
    return json(500, { error: "error_interno" });
  }

  return json(200, respuestaValidada.data);
};
