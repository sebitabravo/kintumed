import type { APIRoute } from "astro";
import { sincronizarEventos } from "@/actions/sincronizar-eventos";
import { validarOrigenPeticion } from "@/lib/origen";
import { evaluarEntradaSync } from "@/lib/sync/protocolo";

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

  const resultado = await sincronizarEventos(evaluado.eventos, locals.supabase);
  if (!resultado.ok) return json(resultado.estado, { error: resultado.codigo });
  return json(200, resultado.datos);
};
