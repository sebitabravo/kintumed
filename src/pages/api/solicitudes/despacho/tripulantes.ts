// Tripulantes asignables al despacho (CU-07 paso 3). Solo lectura: la RPC entrega nombre y cargo de las cuentas activas
// de tripulación, porque la operadora no ve `usuario` por RLS.
import type { APIRoute } from "astro";
import { puedeDespachar, traducirErrorDespacho } from "@/lib/despacho/despacho";
import { validarOrigenPeticion } from "@/lib/origen";

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

type FilaTripulante = { usuario_id: string; nombre: string; cargo: string | null };

export const GET: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });
  const usuario = locals.user;
  if (!usuario) return json(401, { error: "sesion_requerida" });
  if (!puedeDespachar(usuario.rol)) return json(403, { error: "rol_no_autorizado" });

  const { data, error } = await locals.supabase.rpc("listar_tripulantes_despacho");
  if (error) {
    const traducido = traducirErrorDespacho(error);
    return json(traducido.status, { error: traducido.codigo });
  }

  const filas = (data as FilaTripulante[] | null) ?? [];
  return json(200, {
    tripulantes: filas.map((fila) => ({ usuarioId: fila.usuario_id, nombre: fila.nombre, cargo: fila.cargo })),
  });
};
