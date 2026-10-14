import type { APIRoute } from "astro";

const ejecutarCierreSesion: APIRoute = async (context) => {
  const contentType = context.request.headers.get("content-type") ?? "";
  const accept = context.request.headers.get("accept") ?? "";
  const esJson =
    contentType.includes("application/json") ||
    accept.includes("application/json");

  await context.locals.supabase.auth.signOut();

  if (esJson) {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  return context.redirect("/login");
};

export const POST: APIRoute = ejecutarCierreSesion;
export const GET: APIRoute = ejecutarCierreSesion;
