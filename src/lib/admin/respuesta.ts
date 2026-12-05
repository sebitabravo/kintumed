// Respuestas de los formularios de administración: vuelven a la pantalla de origen con un aviso.
import { leerFormularioAcotado, type RechazoCuerpo } from "@/lib/cuerpo";

export function redirigirAdmin(url: URL, ruta: string, parametros: Record<string, string>): Response {
  const destino = new URL(ruta, url);
  for (const [clave, valor] of Object.entries(parametros)) destino.searchParams.set(clave, valor);
  return new Response(null, { status: 303, headers: { Location: `${destino.pathname}${destino.search}` } });
}

export function redirigirAdminUsuarios(url: URL, aviso: string): Response {
  return redirigirAdmin(url, "/admin/usuarios", { aviso });
}

export async function leerFormulario(
  request: Request,
): Promise<{ ok: true; datos: Record<string, string> } | RechazoCuerpo> {
  const cuerpo = await leerFormularioAcotado(request);
  if (!cuerpo.ok) return cuerpo;
  const datos = Object.fromEntries([...cuerpo.formulario].map(([campo, valor]) => [campo, String(valor)]));
  return { ok: true, datos };
}
