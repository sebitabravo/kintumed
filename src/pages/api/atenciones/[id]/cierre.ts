import type { APIRoute } from "astro";
import { z } from "zod";
import { validarOrigenPeticion } from "@/lib/origen";
import { cargarResumenCierre } from "@/lib/supabase/cierre";

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

// CU-23: lo que falta para cerrar. La ficha lo pide cuando la cola termina de sincronizar.
export const GET: APIRoute = async ({ request, url, params, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });
  const usuario = locals.user;
  if (!usuario) return json(401, { error: "sesion_requerida" });
  if (usuario.rol !== "tripulacion") return json(403, { error: "rol_no_autorizado" });

  const atencionId = z.uuid().safeParse(params.id);
  if (!atencionId.success) return json(400, { error: "datos_invalidos" });

  const resultado = await cargarResumenCierre(locals.supabase, atencionId.data);
  if (resultado.ok) return json(200, resultado.resumen);
  if (resultado.motivo === "no_encontrada") return json(404, { error: "atencion_no_encontrada" });
  if (resultado.motivo === "no_autorizado") return json(403, { error: "rol_no_autorizado" });
  return json(500, { error: "error_interno" });
};
