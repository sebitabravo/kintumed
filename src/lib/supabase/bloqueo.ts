import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_INTENTOS_FALLIDOS, MINUTOS_BLOQUEO } from "@/lib/login";

export async function reservarIntentoLogin(
  admin: SupabaseClient,
  recurso: string,
  ahora: Date,
): Promise<boolean> {
  const { data, error } = await admin.rpc("reservar_intento_login", {
    p_recurso: recurso,
    p_ahora: ahora.toISOString(),
    p_max_intentos: MAX_INTENTOS_FALLIDOS,
    p_minutos_bloqueo: MINUTOS_BLOQUEO,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data === true;
}

export async function confirmarExitoLogin(admin: SupabaseClient, recurso: string): Promise<void> {
  const { error } = await admin.rpc("confirmar_intento_login", { p_recurso: recurso, p_exito: true });

  if (error) {
    throw new Error(error.message);
  }
}
