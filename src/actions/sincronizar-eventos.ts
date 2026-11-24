import { esquemaRespuestaSync, traducirErrorSync, type EventoSync } from "@/lib/sync/protocolo";
import type { PuertoRpc } from "./puerto-rpc";

type RegistroSync = PuertoRpc<"sincronizar_eventos", { p_eventos: EventoSync[] }>;

type ResultadoSincronizarEventos =
  | { ok: true; datos: ReturnType<typeof esquemaRespuestaSync.parse> }
  | { ok: false; estado: number; codigo: string };

export async function sincronizarEventos(
  eventos: EventoSync[],
  registro: RegistroSync,
): Promise<ResultadoSincronizarEventos> {
  // La RPC conserva el orden y la idempotencia del lote completo, incluido el cierre (D-106).
  const { data, error } = await registro.rpc("sincronizar_eventos", {
    p_eventos: eventos,
  });
  if (error) {
    const traducido = traducirErrorSync(error);
    if (traducido.status === 500) {
      console.error("error_interno_sync", { code: error.code, message: error.message });
    }
    return { ok: false, estado: traducido.status, codigo: traducido.codigo };
  }

  const respuestaValidada = esquemaRespuestaSync.safeParse(data);
  if (!respuestaValidada.success) {
    console.error("respuesta_rpc_invalida", {
      issues: respuestaValidada.error.issues.map(({ code, path }) => ({ code, path })),
    });
    return { ok: false, estado: 500, codigo: "error_interno" };
  }

  return { ok: true, datos: respuestaValidada.data };
}
