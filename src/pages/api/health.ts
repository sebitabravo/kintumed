import type { APIRoute } from "astro";
import { z } from "zod";
import { checkHealth } from "@/lib/salud";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { obtenerConfiguracionSupabase } from "@/lib/supabase/client";

const status = z.enum(["ok", "degradado"]);
const healthResponse = z.object({
  estado: status,
  componentes: z.object({ base: status, auth: status }),
});

const json = (status: number, body: z.infer<typeof healthResponse>): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

async function probeDatabase(signal: AbortSignal): Promise<boolean> {
  // Solo un ID de catálogo; una tabla vacía también confirma que Postgres respondió.
  const { error } = await crearClienteAdmin().from("tipo_movil").select("id").limit(1).retry(false).abortSignal(signal);
  return error === null;
}

async function probeAuth(signal: AbortSignal): Promise<boolean> {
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
}

export const GET: APIRoute = async () => {
  const body = healthResponse.parse(await checkHealth({ base: probeDatabase, auth: probeAuth }));
  return json(body.estado === "ok" ? 200 : 503, body);
};
