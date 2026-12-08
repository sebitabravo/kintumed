import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./login";

const mocks = vi.hoisted(() => ({
  crearClienteAdmin: vi.fn(() => ({})),
  reservarIntentoLogin: vi.fn(async () => true),
  confirmarExitoLogin: vi.fn(async () => undefined),
  direccionCliente: vi.fn(() => "127.0.0.1"),
  registrarAcceso: vi.fn(async () => undefined),
  obtenerRutaInicioPorRol: vi.fn(() => "/consola"),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: mocks.crearClienteAdmin }));
vi.mock("@/lib/supabase/bloqueo", () => ({
  confirmarExitoLogin: mocks.confirmarExitoLogin,
  reservarIntentoLogin: mocks.reservarIntentoLogin,
}));
vi.mock("@/lib/supabase/auditoria", () => ({
  direccionCliente: mocks.direccionCliente,
  registrarAcceso: mocks.registrarAcceso,
}));
vi.mock("@/middleware", () => ({ obtenerRutaInicioPorRol: mocks.obtenerRutaInicioPorRol }));

const MAX_BYTES_LOGIN = 16 * 1024;
const URL_LOGIN = new URL("http://localhost:4321/api/auth/login");

function contexto(request: Request): APIContext {
  return {
    url: URL_LOGIN,
    request,
    locals: {
      supabase: {
        auth: {
          signInWithPassword: vi.fn(async () => ({
            data: { user: null },
            error: { status: 400 },
          })),
        },
      },
    },
    redirect: (location: string) => new Response(null, { status: 303, headers: { location } }),
  } as unknown as APIContext;
}

describe("POST /api/auth/login: tamaño del cuerpo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("AUDIT_HMAC_KEY", "clave-sintetica-de-prueba");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("rechaza JSON sobre el límite sin Content-Length antes de reservar el intento", async () => {
    const body = JSON.stringify({
      email: "audit@example.invalid",
      password: "x".repeat(MAX_BYTES_LOGIN),
    });
    const request = new Request(URL_LOGIN, {
      method: "POST",
      headers: { Origin: URL_LOGIN.origin, "Content-Type": "application/json" },
      body,
    });

    expect(request.headers.has("content-length")).toBe(false);
    const response = await POST(contexto(request));

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "El contenido supera el tamaño permitido" });
    expect(mocks.reservarIntentoLogin).not.toHaveBeenCalled();
  });

  it("rechaza formularios grandes y vuelve al login con un error claro", async () => {
    const body = new FormData();
    body.set("email", "audit@example.invalid");
    body.set("password", "x".repeat(MAX_BYTES_LOGIN));
    const request = new Request(URL_LOGIN, {
      method: "POST",
      headers: { Origin: URL_LOGIN.origin },
      body,
    });

    const response = await POST(contexto(request));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/login?error=cuerpo_demasiado_grande");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.reservarIntentoLogin).not.toHaveBeenCalled();
  });

  it("devuelve Retry-After y Cache-Control: no-store al responder 429 por bloqueo temporal", async () => {
    mocks.reservarIntentoLogin.mockResolvedValueOnce(false);
    const request = new Request(URL_LOGIN, {
      method: "POST",
      headers: { Origin: URL_LOGIN.origin, "Content-Type": "application/json" },
      body: JSON.stringify({ email: "operadora@example.invalid", password: "clave" }),
    });

    const response = await POST(contexto(request));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("900");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
