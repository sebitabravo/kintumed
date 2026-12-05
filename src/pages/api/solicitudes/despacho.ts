// Despacho (CU-07, KIN-014): una sola llamada a la RPC `despachar_solicitud`, que escribe la atención, la
// tripulación, el hito y los eventos en una transacción (D-67, D-68). El middleware ya exige `operadora` en
// `/api/solicitudes`; la RPC vuelve a exigirlo (autorización doble).
import type { APIRoute } from "astro";
import { esquemaDespacho, puedeDespachar, traducirErrorDespacho } from "@/lib/despacho/despacho";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerJsonAcotado, respuestaRechazoCuerpo } from "@/lib/cuerpo";

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } });

type FilaAtencion = { id?: unknown; numero_fat?: unknown };

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) {
    return json(403, { error: "origen_invalido" });
  }

  const usuario = locals.user;
  if (!usuario) {
    return json(401, { error: "sesion_requerida" });
  }
  if (!puedeDespachar(usuario.rol)) {
    return json(403, { error: "rol_no_autorizado" });
  }

  const cuerpo = await leerJsonAcotado(request);
  if (!cuerpo.ok) return respuestaRechazoCuerpo(cuerpo);
  const entrada = cuerpo.entrada;

  const validado = esquemaDespacho.safeParse(entrada);
  if (!validado.success) {
    return json(400, { error: "datos_invalidos" });
  }
  const datos = validado.data;

  const { data, error } = await locals.supabase.rpc("despachar_solicitud", {
    p_solicitud_id: datos.solicitudId,
    p_movil_id: datos.movilId,
    p_tripulacion: datos.tripulacion.map((miembro) => ({
      usuario_id: miembro.usuarioId,
      funcion: miembro.funcion,
    })),
  });

  if (error) {
    const traducido = traducirErrorDespacho(error);
    return json(traducido.status, { error: traducido.codigo });
  }

  // La RPC devuelve la fila de atencion_traslado; PostgREST puede envolverla en un arreglo.
  const fila = (Array.isArray(data) ? data[0] : data) as FilaAtencion | null | undefined;
  if (typeof fila?.id !== "string" || typeof fila?.numero_fat !== "number") {
    return json(500, { error: "error_interno" });
  }

  return json(201, { ok: true, atencion: { id: fila.id, numeroFat: fila.numero_fat } });
};
