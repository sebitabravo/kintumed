import type { APIRoute } from "astro";
import { obtenerRolDesdeUsuario } from "@/lib/auth";
import { obtenerRutaInicioPorRol } from "@/middleware";

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get("content-type") ?? "";
  const esJson = contentType.includes("application/json");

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
