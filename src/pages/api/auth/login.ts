import type { APIRoute } from "astro";
import { obtenerRolDesdeUsuario } from "@/lib/auth";
import { obtenerRutaInicioPorRol } from "@/middleware";

/**
 * Valida que el origen de la petición (Origin o Referer) coincida con el host del servidor.
 * Protege contra ataques de Login CSRF inducidos por formularios en sitios externos.
 */
export function validarOrigenPeticion(request: Request, url: URL): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.host !== url.host) {
        return false;
      }
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refererUrl = new URL(referer);
      if (refererUrl.host !== url.host) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get("content-type") ?? "";
  const esJson = contentType.includes("application/json");

  // Validación de origen contra ataques de Login CSRF
  if (!validarOrigenPeticion(context.request, context.url)) {
    if (esJson) {
      return new Response(
        JSON.stringify({ error: "Origen no permitido (posible intento CSRF)" }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      );
    }
    return context.redirect("/login?error=origen_invalido");
  }

  let email: string;
  let password: string;

  if (esJson) {
    try {
      const body = await context.request.json();
      email = typeof body?.email === "string" ? body.email.trim() : "";
      password = typeof body?.password === "string" ? body.password : "";
    } catch {
      return new Response(
        JSON.stringify({ error: "Formato JSON inválido" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }
  } else {
    try {
      const formData = await context.request.formData();
      const rawEmail = formData.get("email");
      const rawPassword = formData.get("password");
      email = typeof rawEmail === "string" ? rawEmail.trim() : "";
      password = typeof rawPassword === "string" ? rawPassword : "";
    } catch {
      return context.redirect("/login?error=datos_invalidos");
    }
  }

  if (!email || !password) {
    if (esJson) {
      return new Response(
        JSON.stringify({ error: "Correo electrónico y contraseña requeridos" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }
    return context.redirect("/login?error=datos_invalidos");
  }

  const { data, error } =
    await context.locals.supabase.auth.signInWithPassword({
      email,
      password,
    });

  if (error || !data.user) {
    if (esJson) {
      return new Response(
        JSON.stringify({ error: "Credenciales inválidas" }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );
    }
    return context.redirect("/login?error=credenciales_invalidas");
  }

  const rol = obtenerRolDesdeUsuario(data.user);
  if (!rol) {
    await context.locals.supabase.auth.signOut();
    if (esJson) {
      return new Response(
        JSON.stringify({ error: "Usuario sin rol institucional asignado" }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      );
    }
    return context.redirect("/login?error=sin_rol");
  }

  const redirectUrl = obtenerRutaInicioPorRol(rol);

  if (esJson) {
    return new Response(
      JSON.stringify({ ok: true, redirectUrl }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }

  return context.redirect(redirectUrl);
};
