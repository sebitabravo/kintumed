import type { SupabaseClient } from "@supabase/supabase-js";

// Prellena el recinto de entrega con el destino solicitado (P-2, D-105). Sin destino, la tripulación elige.
export async function cargarDestinoRecinto(supabase: SupabaseClient, atencionId: string): Promise<number | null> {
  try {
    const { data, error } = await supabase
      .from("atencion_traslado")
      .select("solicitud:solicitud_traslado(destino_solicitado_id)")
      .eq("id", atencionId)
      .maybeSingle();
    if (error || !data) return null;
    const destino = (data as { solicitud?: { destino_solicitado_id?: unknown } | null }).solicitud
      ?.destino_solicitado_id;
    return typeof destino === "number" ? destino : null;
  } catch {
    return null;
  }
}
