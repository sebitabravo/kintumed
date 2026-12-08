import type { APIRoute } from "astro";
import { esquemaConfirmacionRecuperacion } from "@/lib/clave/recuperacion";

const AVISO_ENLACE = "/recuperar-clave?aviso=enlace_invalido";
const PAGINA_RECUPERACION = "/recuperar-clave";

function redirigir(destino: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      Location: destino,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export const GET: APIRoute = async (context) => {
  const tokenHash = context.url.searchParams.get("token_hash");
  const tipo = context.url.searchParams.get("type");
  const confirmacion = esquemaConfirmacionRecuperacion.safeParse({ accion: "confirmar", token_hash: tokenHash });
  if (!confirmacion.success || tipo !== "recovery") return redirigir(AVISO_ENLACE);

  const destino = new URL(PAGINA_RECUPERACION, context.url.origin);
  destino.searchParams.set("token_hash", confirmacion.data.token_hash);
  destino.searchParams.set("type", "recovery");
  return redirigir(`${destino.pathname}${destino.search}`);
};
