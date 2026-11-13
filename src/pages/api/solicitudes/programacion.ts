// Fecha de programación de una solicitud programada sin fecha (RF-25, CU-06). El middleware ya exige `operadora` en
// `/api/solicitudes`; la RPC `fijar_programacion` lo vuelve a exigir (autorización doble).
import type { APIRoute } from "astro";
import { puedeDespachar } from "@/lib/despacho/despacho";
import { validarOrigenPeticion } from "@/lib/origen";
import { esquemaProgramacion, traducirErrorProgramacion } from "@/lib/solicitud/programacion";

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } });

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });
  const usuario = locals.user;
  if (!usuario) return json(401, { error: "sesion_requerida" });
  if (!puedeDespachar(usuario.rol)) return json(403, { error: "rol_no_autorizado" });

  let entrada: unknown;
  try {
    entrada = await request.json();
  } catch {
    return json(400, { error: "datos_invalidos" });
  }
  const validado = esquemaProgramacion.safeParse(entrada);
  if (!validado.success) return json(400, { error: "datos_invalidos" });

  const { error } = await locals.supabase.rpc("fijar_programacion", {
    p_solicitud_id: validado.data.solicitudId,
    p_programada_para: validado.data.programadaPara,
  });
  if (error) {
    const traducido = traducirErrorProgramacion(error);
    return json(traducido.status, { error: traducido.codigo });
  }
  return json(200, { ok: true });
};
