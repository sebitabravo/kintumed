import type { APIRoute } from "astro";
import { sincronizarEventos } from "@/actions/sincronizar-eventos";
import { validarOrigenPeticion } from "@/lib/origen";
import { horaDispositivoAdmisible } from "@/lib/sync/hora-dispositivo";
import { evaluarEntradaSync, type ResultadoEntradaSync } from "@/lib/sync/protocolo";

const MAX_BYTES_SYNC = 128 * 1024;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });

  const usuario = locals.user;
  if (!usuario) return json(401, { error: "sesion_requerida" });

  let entrada: unknown;
  const lector = request.body?.getReader();
  if (!lector) return json(400, { error: "datos_invalidos" });

  try {
    const decodificador = new TextDecoder("utf-8", { fatal: true });
    let texto = "";
    let bytes = 0;
    for (;;) {
      const fragmento = await lector.read();
      if (fragmento.done) break;
      bytes += fragmento.value.byteLength;
      if (bytes > MAX_BYTES_SYNC) {
        void lector.cancel().catch(() => {});
        return json(413, { error: "cuerpo_demasiado_grande" });
      }
      texto += decodificador.decode(fragmento.value, { stream: true });
    }
    entrada = JSON.parse(texto + decodificador.decode());
  } catch (error) {
    // Sin mensaje crudo: SyntaxError puede citar fragmentos del cuerpo pedido (PII potencial).
    const causa = error instanceof SyntaxError ? "sintaxis_json" : error instanceof Error ? error.name : "desconocida";
    console.error("cuerpo_json_ilegible", { causa });
    return json(400, { error: "datos_invalidos" });
  } finally {
    lector.releaseLock();
  }

  let evaluado: ResultadoEntradaSync;
  try {
    evaluado = evaluarEntradaSync(entrada, usuario);
  } catch (error) {
    // Un JSON anidado a gran profundidad agota la pila de Zod (RangeError). Un 500 dejaría el lote
    // reintentándose para siempre en la cola del dispositivo; 400 lo aparta como rechazo definitivo.
    console.error("lote_sync_ilegible", { causa: error instanceof Error ? error.name : "desconocida" });
    return json(400, { error: "datos_invalidos" });
  }
  if (!evaluado.ok) return json(evaluado.status, { error: evaluado.codigo });

  const ahoraMs = Date.now();
  if (!evaluado.eventos.every((evento) => horaDispositivoAdmisible(evento.ocurridoEn, ahoraMs))) {
    return json(422, { error: "hora_fuera_de_rango" });
  }

  const resultado = await sincronizarEventos(evaluado.eventos, locals.supabase);
  if (!resultado.ok) return json(resultado.estado, { error: resultado.codigo });
  return json(200, resultado.datos);
};
