// Respuestas de los formularios de administración: vuelven a la pantalla de origen con un aviso.
import type { UserRole } from "@/db/enums";
import { leerFormularioAcotado, type RechazoCuerpo } from "@/lib/cuerpo";
import type { EstadoMfaSesion } from "@/lib/mfa/aal";

export function exigirAdminConMfa(locals: {
  user?: { id: string; rol: UserRole } | null;
  mfa?: EstadoMfaSesion;
}): { ok: true; usuario: { id: string; rol: UserRole } } | { ok: false; respuesta: Response } {
  const usuario = locals.user;
  if (!usuario) {
    return { ok: false, respuesta: new Response(null, { status: 303, headers: { Location: "/login" } }) };
  }
  if (usuario.rol !== "admin" || locals.mfa?.aal !== "aal2") {
    return { ok: false, respuesta: new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } }) };
  }
  return { ok: true, usuario };
}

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
