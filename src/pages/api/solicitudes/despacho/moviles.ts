// Móviles compatibles para despachar (CU-07 paso 2, KIN-014). Solo lectura: la RPC aplica disponibilidad,
// atención abierta (D-68), vigencia de móvil y de base (D-31) y compatibilidad de tipo (D-69).
import type { APIRoute } from "astro";
import { esquemaListadoMoviles, puedeDespachar, traducirErrorDespacho } from "@/lib/despacho/despacho";
import { validarOrigenPeticion } from "@/lib/origen";

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

type FilaMovil = {
  movil_id: number;
  numero: string;
  tipo_codigo: string;
  base_codigo: string;
  base_nombre: string;
};

export const GET: APIRoute = async ({ request, url, locals }) => {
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

  const validado = esquemaListadoMoviles.safeParse({ solicitudId: url.searchParams.get("solicitudId") });
  if (!validado.success) {
    return json(400, { error: "datos_invalidos" });
  }

  const { data, error } = await locals.supabase.rpc("listar_moviles_compatibles", {
    p_solicitud_id: validado.data.solicitudId,
  });

  if (error) {
    const traducido = traducirErrorDespacho(error);
    return json(traducido.status, { error: traducido.codigo });
  }

  const filas = (data as FilaMovil[] | null) ?? [];
  return json(200, {
    moviles: filas.map((fila) => ({
      movilId: fila.movil_id,
      numero: fila.numero,
      tipoCodigo: fila.tipo_codigo,
      baseCodigo: fila.base_codigo,
      baseNombre: fila.base_nombre,
    })),
  });
};
