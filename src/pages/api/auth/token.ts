// Token efímero para Realtime (D-37): la cookie HttpOnly sigue siendo la única credencial
// persistente. Este endpoint nunca devuelve refresh_token ni datos del usuario.
import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";

const MARGEN_RENOVACION_SEGUNDOS = 60;

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      Pragma: "no-cache",
    },
  });

type SesionToken = {
  access_token?: unknown;
  expires_at?: unknown;
  expires_in?: unknown;
};

function vencimientoEnSegundos(sesion: SesionToken): number | null {
  const expiresAt = Number(sesion.expires_at);
  if (Number.isFinite(expiresAt) && expiresAt > 0) return Math.floor(expiresAt);

  const expiresIn = Number(sesion.expires_in);
  if (Number.isFinite(expiresIn) && expiresIn > 0) {
    return Math.floor(Date.now() / 1000) + Math.floor(expiresIn);
  }
  return null;
}

function accessTokenValido(sesion: SesionToken): string | null {
  return typeof sesion.access_token === "string" && sesion.access_token ? sesion.access_token : null;
}

export const GET: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) {
    return json(403, { error: "origen_invalido" });
  }
  if (!locals.user) {
    return json(401, { error: "sesion_requerida" });
  }

  const { data, error } = await locals.supabase.auth.getSession();
  if (error || !data.session) {
    return json(401, { error: "sesion_requerida" });
  }

  let sesion: SesionToken = data.session;
  const ahora = Date.now();
  const expiraEn = vencimientoEnSegundos(sesion);
  if (expiraEn === null) {
    return json(401, { error: "sesion_invalida" });
  }

  if (expiraEn * 1000 <= ahora + MARGEN_RENOVACION_SEGUNDOS * 1000) {
    const renovada = await locals.supabase.auth.refreshSession();
    if (renovada.error || !renovada.data.session) {
      return json(401, { error: "sesion_renovacion_fallida" });
    }
    sesion = renovada.data.session;
  }

  const accessToken = accessTokenValido(sesion);
  const expiresAt = vencimientoEnSegundos(sesion);
  if (!accessToken || expiresAt === null) {
    return json(401, { error: "sesion_invalida" });
  }

  return json(200, { accessToken, expiresAt });
};
