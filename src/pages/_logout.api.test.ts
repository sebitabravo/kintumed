import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as logoutPost, GET as logoutGet } from "./api/auth/logout";
import { AVISO_CIERRE_SESION } from "@/lib/auth";

const auditoria = vi.hoisted(() => ({
  registrarAcceso: vi.fn(),
  resultadosRecientesLogin: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/auditoria", () => auditoria);

describe("/api/auth/logout", () => {
  let mockSignOut: ReturnType<typeof vi.fn>;
  let mockRedirect: ReturnType<typeof vi.fn>;

  const crearContextoLogout = (
    method = "POST",
    acceptJson = false,
    confirmar = false,
    origin?: string,
  ): APIContext => {
    mockRedirect = vi.fn((destino: string, status = 302) => {
      return new Response(null, {
        status,
        headers: { Location: destino },
      });
    });

    const url = new URL("http://localhost:4321/api/auth/logout");
    const headers = new Headers();
    if (acceptJson) {
      headers.set("Accept", "application/json");
    }
    if (origin) {
      headers.set("Origin", origin);
    }

    let body: BodyInit | undefined;
    if (method === "POST" && confirmar) {
      if (acceptJson) {
        headers.set("Content-Type", "application/json");
        body = JSON.stringify({ confirmar: true });
      } else {
        const formData = new FormData();
        formData.set("confirmar", "si");
        body = formData;
      }
    }

    const request = new Request(url, {
      method,
      headers,
      body,
    });

    return {
      url,
      request,
      cookies: {
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
      },
      locals: {
        supabase: {
          auth: {
            signOut: mockSignOut,
          },
        },
        user: null,
      },
      redirect: mockRedirect,
    } as unknown as APIContext;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockSignOut = vi.fn().mockResolvedValue({ error: null });
  });

  it("POST sin confirmación explícita no cierra sesión y lleva a la página de aviso /logout (#9, KIN-044)", async () => {
    const ctx = crearContextoLogout("POST", false);
    const res = await logoutPost(ctx);

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(res.status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/logout");
  });

  it("POST JSON sin confirmación responde HTTP 409 con el aviso y no cierra sesión", async () => {
    const ctx = crearContextoLogout("POST", true);
    const res = await logoutPost(ctx);

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.requiereConfirmacion).toBe(true);
    expect(json.aviso).toBe(AVISO_CIERRE_SESION);
  });

  it("POST con confirmación explícita cierra sesión y redirige a /login", async () => {
    const ctx = crearContextoLogout("POST", false, true);
    const res = await logoutPost(ctx);

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");
  });

  it("POST JSON con confirmación explícita cierra sesión y retorna { ok: true }", async () => {
    const ctx = crearContextoLogout("POST", true, true);
    const res = await logoutPost(ctx);

    expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
  });

  it("rechaza POST JSON con Origin externo sin cerrar sesión", async () => {
    const ctx = crearContextoLogout("POST", true, true, "https://attacker.example");

    const res = await logoutPost(ctx);

    expect(res.status).toBe(403);
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it("GET rechaza la mutación con HTTP 405 Method Not Allowed, cabecera Allow: POST y NO invoca signOut", async () => {
    const ctx = crearContextoLogout("GET", false);
    const res = await logoutGet(ctx);

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("POST");
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
