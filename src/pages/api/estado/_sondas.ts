import { z } from "zod";
import type { Componente, ResultadoSonda } from "@/lib/estado/dominio";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { obtenerConfiguracionSupabase } from "@/lib/supabase/client";

const TIEMPO_MAXIMO_MS = 1500;
type Sonda = (signal: AbortSignal) => Promise<boolean>;

const sondas: Record<Componente, Sonda> = {
  async base(signal) {
    // Solo un ID de catálogo; una tabla vacía también confirma que Postgres respondió.
    const { error } = await crearClienteAdmin().from("tipo_movil").select("id")
      .limit(1).retry(false).abortSignal(signal);
    return error === null;
  },
  async auth(signal) {
    // getUser() sin sesión puede fallar en el SDK sin llegar al servicio de Auth.
    const { url, anonKey } = obtenerConfiguracionSupabase();
    const response = await fetch(new URL("/auth/v1/health", url), {
      headers: { apikey: anonKey },
      cache: "no-store",
      redirect: "error",
      signal,
    });
    await response.body?.cancel();
    return response.ok;
  },
};

export async function medirSonda(componente: Componente): Promise<ResultadoSonda> {
  const inicio = performance.now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Acota la espera aunque el cliente ignore la cancelación.
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
      controller.abort();
    }, TIEMPO_MAXIMO_MS);
  });
  let ok = false;
  try {
    ok = await Promise.race([sondas[componente](controller.signal), timeout]);
  } catch {
    // El resumen no expone errores ni detalles internos de Supabase.
  } finally {
    clearTimeout(timer);
  }
  return { ok, latenciaMs: Math.round(performance.now() - inicio) };
}

const status = z.enum(["ok", "degradado"]);
const healthResponse = z.object({
  estado: status,
  componentes: z.object({ base: status, auth: status }),
});

export async function medirSalud(): Promise<Record<Componente, ResultadoSonda>> {
  const [base, auth] = await Promise.all([medirSonda("base"), medirSonda("auth")]);
  return { base, auth };
}

export function responderSalud({ base, auth }: Record<Componente, ResultadoSonda>): Response {
  const body = healthResponse.parse({
    estado: base.ok && auth.ok ? "ok" : "degradado",
    componentes: { base: base.ok ? "ok" : "degradado", auth: auth.ok ? "ok" : "degradado" },
  });
  return new Response(JSON.stringify(body), {
    status: body.estado === "ok" ? 200 : 503,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
