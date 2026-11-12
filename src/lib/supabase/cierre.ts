import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

export const esquemaResumenCierre = z
  .object({
    estado: z.string(),
    faltantes: z.array(z.string()),
  })
  .strict();

export type ResumenCierre = z.infer<typeof esquemaResumenCierre>;
export type ResultadoResumenCierre =
  | { ok: true; resumen: ResumenCierre }
  | { ok: false; motivo: "no_encontrada" | "no_autorizado" | "error" };

// La tripulación no puede leer control_signos ni entrega_paciente (RLS): la base responde solo con códigos.
export async function cargarResumenCierre(
  supabase: SupabaseClient,
  atencionId: string,
): Promise<ResultadoResumenCierre> {
  try {
    const { data, error } = await supabase.rpc("atencion_resumen_cierre", { p_atencion_id: atencionId });
    if (error) {
      if (error.code === "P0002") return { ok: false, motivo: "no_encontrada" };
      if (error.code === "42501") return { ok: false, motivo: "no_autorizado" };
      return { ok: false, motivo: "error" };
    }
    const validado = esquemaResumenCierre.safeParse(data);
    return validado.success ? { ok: true, resumen: validado.data } : { ok: false, motivo: "error" };
  } catch {
    return { ok: false, motivo: "error" };
  }
}
