import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import pg from "pg";

export interface UsuarioSintetico {
  id: string;
  clave: string;
  correo: string;
}

const llamarAdminApi = (metodo: string, ruta: string, cuerpo: unknown) =>
  fetch(`${process.env.PUBLIC_SUPABASE_URL}${ruta}`, {
    method: metodo,
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(cuerpo),
  });

// Auth se crea por la API admin. El rol vive en `usuario`: el trigger usuario_sincronizar_rol_jwt lo copia
// a app_metadata, así que el JWT del login ya lo trae.
export const asegurarUsuarioSintetico = async (
  db: pg.Client,
  { correo, rol, nombre, cargo }: { correo: string; rol: string; nombre: string; cargo: string },
): Promise<UsuarioSintetico> => {
  const correoEfectivo = correo.replace("@", `+${randomUUID()}@`);
  const clave = `${randomUUID()}-Aa1`;
  const respuesta = await llamarAdminApi("POST", "/auth/v1/admin/users", {
    email: correoEfectivo,
    password: clave,
    email_confirm: true,
  });
  const id = ((await respuesta.json()) as { id: string }).id;

  // No borrar estas cuentas: `evento.actor_id` puede referenciarlas y el historial es append-only.
  await db.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
     VALUES ($1, (SELECT id FROM public.rol WHERE codigo = $2), $3, $4,
             (SELECT id FROM public.base ORDER BY id LIMIT 1), TRUE, now())`,
    [id, rol, nombre, cargo],
  );
  return { id, clave, correo: correoEfectivo };
};

export const iniciarSesion = async (page: Page, correo: string, clave: string): Promise<void> => {
  await page.goto("/login");
  await page.locator("#email").fill(correo);
  await page.locator("#password").fill(clave);
  const respuestaLoginPendiente = page.waitForResponse((respuesta) => {
    const solicitud = respuesta.request();
    return solicitud.method() === "POST" && new URL(respuesta.url()).pathname === "/api/auth/login";
  });
  const regresoLoginPendiente = page.waitForResponse(
    (respuesta) => {
      if (!respuesta.request().isNavigationRequest()) return false;
      const location = respuesta.headers().location;
      return Boolean(location && new URL(location, respuesta.url()).pathname.startsWith("/login"));
    },
    { timeout: 0 },
  );
  await page.getByTestId("login-submit-button").click();
  const respuestaLogin = await respuestaLoginPendiente;
  if (respuestaLogin.status() >= 400) {
    throw new Error(`El endpoint de login respondió HTTP ${respuestaLogin.status()}.`);
  }

  const location = respuestaLogin.headers().location;
  if (location) {
    const destino = new URL(location, respuestaLogin.url());
    if (destino.pathname.startsWith("/login")) {
      const codigo = destino.searchParams.get("error") ?? "sin código";
      throw new Error(`Inicio de sesión rechazado (${codigo}).`);
    }
  }

  const navegacion = await Promise.race([
    page
      .waitForURL((url) => !url.pathname.startsWith("/login"), { waitUntil: "domcontentloaded" })
      .then(() => null),
    regresoLoginPendiente,
  ]);
  if (navegacion) {
    const destino = new URL(navegacion.headers().location!, navegacion.url());
    const codigo = destino.searchParams.get("error") ?? "sin código";
    throw new Error(`La navegación después del login volvió a /login (${codigo}).`);
  }
};
