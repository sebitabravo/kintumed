import type { SupabaseClient } from "@supabase/supabase-js";

export type Recinto = { id: number; nombre: string };
export type ResultadoRecintos = { ok: true; recintos: Recinto[] } | { ok: false };

// Solo recintos vigentes (P-2, D-105): la entrega no puede apuntar a un recinto inactivo.
// Si el catálogo no carga, el formulario de entrega queda deshabilitado y la ficha sigue visible.
export async function cargarRecintosVigentes(supabase: SupabaseClient): Promise<ResultadoRecintos> {
  try {
    const { data, error } = await supabase
      .from("recinto")
      .select("id, nombre")
      .eq("vigente", true)
      .order("nombre");
    if (error || !data) return { ok: false };
    return { ok: true, recintos: data.map(({ id, nombre }) => ({ id, nombre })) };
  } catch {
    return { ok: false };
  }
}
