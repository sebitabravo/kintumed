import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as logoutPost, GET as logoutGet } from "./api/auth/logout";

const auditoria = vi.hoisted(() => ({
  registrarAcceso: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/auditoria", () => auditoria);

describe("/api/auth/logout", () => {
  let mockSignOut: ReturnType<typeof vi.fn>;
  let mockRedirect: ReturnType<typeof vi.fn>;

  const crearContextoLogout = (opciones: {
    method?: string;
    confirmar?: boolean;
    origin?: string;
  } = {}): APIContext => {
    const { method = "POST", confirmar = false, origin } = opciones;
    mockRedirect = vi.fn((destino: string, status = 302) =>
      new Response(null, { status, headers: { Location: destino } }),
    );

    const url = new URL("http://localhost:4321/api/auth/logout");
    const headers = new Headers();
    if (origin) headers.set("Origin", origin);

    let body: BodyInit | undefined;
    if (method === "POST" && confirmar) {
      const formData = new FormData();
      formData.set("confirmar", "si");
      body = formData;
    }

    const request = new Request(url, { method, headers, body });
    return {
      url,
      request,
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: { supabase: { auth: { signOut: mockSignOut } }, user: null },
      redirect: mockRedirect,
    } as unknown as APIContext;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockSignOut = vi.fn().mockResolvedValue({ error: null });
  });

  it("POST sin confirmación explícita no cierra sesión y redirige a /logout", async () => {
    const res = await logoutPost(crearContextoLogout());

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(res.status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/logout");
  });

  it("POST con confirmación explícita cierra sesión, borra la cookie de recuperación y redirige a /login", async () => {
    const ctx = crearContextoLogout({ confirmar: true });
    const res = await logoutPost(ctx);

    expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(ctx.cookies.delete).toHaveBeenCalledWith("kintumed_recuperacion", { path: "/" });
    expect(res.status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");
  });

  it("POST JSON no es un cliente soportado y no cierra sesión", async () => {
    const url = new URL("http://localhost:4321/api/auth/logout");
    const request = new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmar: true }),
    });
    mockRedirect = vi.fn((destino: string, status = 302) =>
      new Response(null, { status, headers: { Location: destino } }),
    );
    const ctx = {
      url,
      request,
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: { supabase: { auth: { signOut: mockSignOut } }, user: null },
      redirect: mockRedirect,
    } as unknown as APIContext;

    const res = await logoutPost(ctx);

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(res.status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/logout");
  });

  it("rechaza POST con Origin externo sin cerrar sesión", async () => {
    const res = await logoutPost(
      crearContextoLogout({ confirmar: true, origin: "https://attacker.example" }),
    );

    expect(res.status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login?error=origen_invalido");
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it("GET responde 405 y Allow: POST sin invocar signOut", async () => {
    const ctx = crearContextoLogout({ method: "GET" });
    const res = await logoutGet(ctx);

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("POST");
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
