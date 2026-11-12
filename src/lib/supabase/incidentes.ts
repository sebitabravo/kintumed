import type { SupabaseClient } from "@supabase/supabase-js";

export type TipoIncidente = { id: number; nombre: string };
export type ResultadoTiposIncidente = { ok: true; tipos: TipoIncidente[] } | { ok: false };

// El formulario de incidentes queda deshabilitado si el catálogo no carga; la ficha sigue visible.
export async function cargarTiposIncidente(supabase: SupabaseClient): Promise<ResultadoTiposIncidente> {
  try {
    const { data, error } = await supabase
      .from("tipo_incidente")
      .select("id, nombre")
      .order("nombre");
    if (error || !data) return { ok: false };
    return { ok: true, tipos: data.map(({ id, nombre }) => ({ id, nombre })) };
  } catch {
    return { ok: false };
  }
}
