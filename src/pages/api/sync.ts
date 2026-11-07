import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import {
  esquemaRespuestaSync,
  evaluarEntradaSync,
  puedeSincronizar,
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
  if (!puedeSincronizar(usuario.rol)) return json(403, { error: "rol_no_autorizado" });

  let entrada: unknown;
  try {
    entrada = await request.json();
  } catch {
    return json(400, { error: "datos_invalidos" });
  }

  const evaluado = evaluarEntradaSync(entrada, usuario);
  if (!evaluado.ok) return json(evaluado.status, { error: evaluado.codigo });

  const { data, error } = await locals.supabase.rpc("sincronizar_eventos", {
    p_eventos: evaluado.eventos,
  });
  if (error) {
    const traducido = traducirErrorSync(error);
    return json(traducido.status, { error: traducido.codigo });
  }

  const cuerpo = Array.isArray(data) ? data[0] : data;
  const respuestaValidada = esquemaRespuestaSync.safeParse(cuerpo);
  if (!respuestaValidada.success) return json(500, { error: "error_interno" });

  return json(200, respuestaValidada.data);
};
