import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { generarCodigoTotp, segundosHastaProximoPaso } from "../../scripts/e2e/totp";

export interface UsuarioSintetico {
  id: string;
  clave: string;
  correo: string;
}

export interface OpcionesUsuarioSintetico {
  // Las cuentas de administración enrolan un factor TOTP por defecto (ASVS V4.3.1). Esta opción lo omite.
  sinSegundoFactor?: boolean;
  // Enrola un factor TOTP también en cuentas que no son de administración.
  conSegundoFactor?: boolean;
}

// Secreto TOTP por correo de las cuentas con factor creadas en esta corrida. Solo vive en memoria del worker.
const secretosTotp = new Map<string, string>();

const MARGEN_VENTANA_SEGUNDOS = 3;

const esperar = (ms: number): Promise<void> => new Promise((resolver) => setTimeout(resolver, ms));

// El código TOTP cambia cada 30 s. Con menos de 3 s restantes espera al paso siguiente para no enviarlo vencido.
export const codigoTotpActual = async (secreto: string): Promise<string> => {
  const restante = segundosHastaProximoPaso(Date.now());
  if (restante < MARGEN_VENTANA_SEGUNDOS) await esperar((restante + 0.5) * 1000);
  return generarCodigoTotp({ secreto, tiempoMs: Date.now() });
};

// Auth puede rechazar un código ya usado en el mismo paso: el reintento espera al paso siguiente.
const esperarProximoPaso = (): Promise<void> => esperar((segundosHastaProximoPaso(Date.now()) + 0.5) * 1000);

export const secretoTotpDe = (correo: string): string => {
  const secreto = secretosTotp.get(correo);
  if (!secreto) throw new Error(`No hay secreto TOTP para ${correo}: cree la cuenta con asegurarUsuarioSintetico.`);
  return secreto;
};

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

// Enrola el factor con la cuenta recién creada, igual que la pantalla de alta: inicio de sesión aal1,
// enroll, y el primer código que verifica el factor y deja la sesión en aal2.
const enrolarSegundoFactor = async (correo: string, clave: string): Promise<void> => {
  const cliente = createClient(process.env.PUBLIC_SUPABASE_URL ?? "", process.env.PUBLIC_SUPABASE_ANON_KEY ?? "", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error: errorSesion } = await cliente.auth.signInWithPassword({ email: correo, password: clave });
  if (errorSesion) throw new Error(`No se pudo iniciar sesión para enrolar el factor: ${errorSesion.message}`);
  const { data: alta, error: errorAlta } = await cliente.auth.mfa.enroll({ factorType: "totp", friendlyName: "E2E" });
  if (errorAlta) throw new Error(`No se pudo enrolar el factor TOTP: ${errorAlta.message}`);
  const codigo = await codigoTotpActual(alta.totp.secret);
  const { error: errorVerificacion } = await cliente.auth.mfa.challengeAndVerify({ factorId: alta.id, code: codigo });
  if (errorVerificacion) throw new Error(`No se pudo verificar el factor TOTP: ${errorVerificacion.message}`);
  secretosTotp.set(correo, alta.totp.secret);
};

// Auth se crea por la API admin. El rol vive en `usuario`: el trigger usuario_sincronizar_rol_jwt lo copia
// a app_metadata, así que el JWT del login ya lo trae.
export const asegurarUsuarioSintetico = async (
  db: pg.Client,
  { correo, rol, nombre, cargo }: { correo: string; rol: string; nombre: string; cargo: string },
  opciones: OpcionesUsuarioSintetico = {},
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

  const conFactor = opciones.conSegundoFactor ?? (rol === "admin" && !opciones.sinSegundoFactor);
  if (conFactor) await enrolarSegundoFactor(correoEfectivo, clave);
  return { id, clave, correo: correoEfectivo };
};

// Segundo paso del login: el código se reintenta una vez en el paso siguiente si Auth lo rechaza.
const completarSegundoFactor = async (page: Page, correo: string): Promise<void> => {
  const secreto = secretoTotpDe(correo);
  await page.waitForURL((url) => url.pathname === "/login/mfa", { waitUntil: "domcontentloaded" });
  for (let intento = 1; intento <= 2; intento++) {
    await page.locator("#codigo").fill(await codigoTotpActual(secreto));
    const respuestaVerificar = page.waitForResponse(
      (respuesta) =>
        respuesta.request().method() === "POST" && new URL(respuesta.url()).pathname === "/api/auth/mfa/verificar",
    );
    await page.getByTestId("mfa-submit-button").click();
    const location = (await respuestaVerificar).headers().location ?? "";
    const destino = new URL(location, page.url());
    if (destino.pathname === "/login/mfa" && destino.searchParams.has("error")) {
      if (intento === 2) {
        throw new Error(`El segundo factor fue rechazado (${destino.searchParams.get("error")}).`);
      }
      await esperarProximoPaso();
      continue;
    }
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), { waitUntil: "domcontentloaded" });
    return;
  }
};

export const iniciarSesion = async (page: Page, correo: string, clave: string): Promise<void> => {
  await page.goto("/login");
  await page.locator("#email").fill(correo);
  await page.locator("#password").fill(clave);
  const respuestaLoginPendiente = page.waitForResponse((respuesta) => {
    const solicitud = respuesta.request();
    return solicitud.method() === "POST" && new URL(respuesta.url()).pathname === "/api/auth/login";
  });
  // Solo /login exacto es un fallo: /login/mfa es el segundo paso, no un rechazo.
  const regresoLoginPendiente = page.waitForResponse(
    (respuesta) => {
      if (!respuesta.request().isNavigationRequest()) return false;
      const location = respuesta.headers().location;
      return Boolean(location && new URL(location, respuesta.url()).pathname === "/login");
    },
    { timeout: 0 },
  );
  // Con segundo factor se sale antes del race: sin este manejador, el fin del test rechaza la espera y lo falla.
  regresoLoginPendiente.catch(() => undefined);
  await page.getByTestId("login-submit-button").click();
  const respuestaLogin = await respuestaLoginPendiente;
  if (respuestaLogin.status() >= 400) {
    throw new Error(`El endpoint de login respondió HTTP ${respuestaLogin.status()}.`);
  }

  const location = respuestaLogin.headers().location;
  if (location) {
    const destino = new URL(location, respuestaLogin.url());
    if (destino.pathname === "/login") {
      const codigo = destino.searchParams.get("error") ?? "sin código";
      throw new Error(`Inicio de sesión rechazado (${codigo}).`);
    }
    if (destino.pathname === "/login/mfa") {
      await completarSegundoFactor(page, correo);
      return;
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
