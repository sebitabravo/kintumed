import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import pg from "pg";

export interface UsuarioSintetico {
  id: string;
  clave: string;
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
  const clave = `${randomUUID()}-Aa1`;
  const existente = await db.query<{ id: string }>("SELECT id FROM auth.users WHERE email = $1", [correo]);
  let id = existente.rows[0]?.id ?? "";
  if (id) {
    await llamarAdminApi("PUT", `/auth/v1/admin/users/${id}`, { password: clave });
  } else {
    const respuesta = await llamarAdminApi("POST", "/auth/v1/admin/users", {
      email: correo,
      password: clave,
      email_confirm: true,
    });
    id = ((await respuesta.json()) as { id: string }).id;
  }
  await db.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
     VALUES ($1, (SELECT id FROM public.rol WHERE codigo = $2), $3, $4,
             (SELECT id FROM public.base ORDER BY id LIMIT 1), TRUE, now())
     ON CONFLICT (id) DO UPDATE SET rol_id = EXCLUDED.rol_id, activo = TRUE`,
    [id, rol, nombre, cargo],
  );
  return { id, clave };
};

export const iniciarSesion = async (page: Page, correo: string, clave: string): Promise<void> => {
  await page.goto("/login");
  await page.locator("#email").fill(correo);
  await page.locator("#password").fill(clave);
  await page.getByTestId("login-submit-button").click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
};
