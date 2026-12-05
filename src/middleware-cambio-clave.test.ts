import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext, MiddlewareNext } from "astro";
import type { User } from "@supabase/supabase-js";
import { onRequest } from "./middleware";
import * as serverSupabase from "./lib/supabase/server";
import * as adminSupabase from "./lib/supabase/admin";
import { requiereVerificacionSegundoFactor } from "./lib/mfa/aal";

vi.mock("@/lib/mfa/aal", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/mfa/aal")>();
  return { ...real, requiereVerificacionSegundoFactor: vi.fn(real.requiereVerificacionSegundoFactor) };
});

const base64Url = (objeto: unknown): string => Buffer.from(JSON.stringify(objeto), "utf8").toString("base64url");
const tokenAal = (aal: string): string => `${base64Url({ alg: "HS256" })}.${base64Url({ aal })}.firma`;

describe("onRequest: identificador de petición (C)", () => {
  let mockNext: MiddlewareNext;
  let mockGetUser: ReturnType<typeof vi.fn>;
  let mockGetSession: ReturnType<typeof vi.fn>;

  const peticion = (ruta: string, metodo = "GET") => {
    const url = new URL(`http://localhost:4321${ruta}`);
    const context = {
      url,
      request: new Request(url, { method: metodo }),
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: {} as App.Locals,
      redirect: (destino: string, status = 302) => new Response(null, { status, headers: { Location: destino } }),
    } as unknown as APIContext;
    return { context, respuesta: onRequest(context, mockNext) as Promise<Response> };
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockNext = vi.fn(async () => new Response("OK", { status: 200 }));
    mockGetUser = vi.fn().mockResolvedValue({ data: { user: null }, error: null });
    mockGetSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
    vi.spyOn(serverSupabase, "crearClienteServidor").mockReturnValue({
      auth: { getUser: mockGetUser, getSession: mockGetSession },
    } as unknown as ReturnType<typeof serverSupabase.crearClienteServidor>);
    vi.spyOn(adminSupabase, "crearClienteAdmin").mockReturnValue({
      from: vi.fn(() => ({ insert: vi.fn().mockResolvedValue({ error: null }) })),
    } as unknown as ReturnType<typeof adminSupabase.crearClienteAdmin>);
  });

  it("fija idPeticion en locals y lo publica en X-Request-Id también en las respuestas de error", async () => {
    const { context, respuesta } = peticion("/api/bandeja");
    const res = await respuesta;

    expect(res.status).toBe(401);
    expect(context.locals.idPeticion).toMatch(/^[0-9a-f]{12}$/);
    expect(res.headers.get("X-Request-Id")).toBe(context.locals.idPeticion);
  });

  it("publica X-Request-Id también en los activos estáticos", async () => {
    const { context, respuesta } = peticion("/_astro/bundle.js");
    const res = await respuesta;

    expect(res.headers.get("X-Request-Id")).toBe(context.locals.idPeticion);
  });

  it("registra el fallo no controlado con el identificador y vuelve a lanzarlo", async () => {
    const usuario = { id: "u-1", app_metadata: { role: "operadora" }, user_metadata: {}, aud: "authenticated", created_at: "", email: "o@kintumed.local" } as unknown as User;
    mockGetUser.mockResolvedValueOnce({ data: { user: usuario }, error: null });
    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: "u-1" }, access_token: tokenAal("aal2"), expires_at: 1_900_000_000 } },
      error: null,
    });
    vi.mocked(requiereVerificacionSegundoFactor).mockImplementationOnce(() => {
      throw new Error("fallo de prueba");
    });
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    const { context, respuesta } = peticion("/consola");

    await expect(respuesta).rejects.toThrow("fallo de prueba");
    expect(consola).toHaveBeenCalledWith("[middleware] error no controlado", {
      idPeticion: context.locals.idPeticion,
      causa: "Error",
    });
  });
});

describe("onRequest: cambio de clave obligatorio (B)", () => {
  let mockNext: MiddlewareNext;
  let mockGetUser: ReturnType<typeof vi.fn>;
  let mockGetSession: ReturnType<typeof vi.fn>;

  const usuario = (rol: string, opciones: { factor?: boolean; debeCambiar?: boolean } = {}): User =>
    ({
      id: "u-1",
      app_metadata: { role: rol, ...(opciones.debeCambiar ? { debe_cambiar_clave: true } : {}) },
      user_metadata: {},
      aud: "authenticated",
      created_at: new Date().toISOString(),
      email: `${rol}@kintumed.local`,
      factors: opciones.factor ? [{ id: "f-1", status: "verified", factor_type: "totp" }] : [],
    }) as unknown as User;

  const configurarSesion = (authUser: User, aal: string) => {
    mockGetUser.mockResolvedValueOnce({ data: { user: authUser }, error: null });
    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: authUser.id }, access_token: tokenAal(aal), expires_at: 1_900_000_000 } },
      error: null,
    });
  };

  const peticion = (ruta: string, metodo = "GET") => {
    const url = new URL(`http://localhost:4321${ruta}`);
    const context = {
      url,
      request: new Request(url, { method: metodo }),
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: {} as App.Locals,
      redirect: (destino: string, status = 302) => new Response(null, { status, headers: { Location: destino } }),
    } as unknown as APIContext;
    return onRequest(context, mockNext) as Promise<Response>;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockNext = vi.fn(async () => new Response("OK", { status: 200 }));
    mockGetUser = vi.fn().mockResolvedValue({ data: { user: null }, error: null });
    mockGetSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
    vi.spyOn(serverSupabase, "crearClienteServidor").mockReturnValue({
      auth: { getUser: mockGetUser, getSession: mockGetSession },
    } as unknown as ReturnType<typeof serverSupabase.crearClienteServidor>);
    vi.spyOn(adminSupabase, "crearClienteAdmin").mockReturnValue({
      from: vi.fn(() => ({ insert: vi.fn().mockResolvedValue({ error: null }) })),
    } as unknown as ReturnType<typeof adminSupabase.crearClienteAdmin>);
  });

  it("manda a /cuenta/clave a quien debe cambiarla antes de entrar a la consola", async () => {
    configurarSesion(usuario("operadora", { debeCambiar: true }), "aal1");
    const res = await peticion("/consola");

    expect(res.headers.get("Location")).toBe("/cuenta/clave");
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("responde 403 cambio_clave_requerido a la API en lugar de redirigir", async () => {
    configurarSesion(usuario("operadora", { debeCambiar: true }), "aal1");
    const res = await peticion("/api/bandeja");

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "cambio_clave_requerido" });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it.each([
    ["/cuenta/clave", "GET"],
    ["/logout", "GET"],
    ["/api/cuenta/clave", "POST"],
  ])("deja pasar %s (%s) mientras la clave está vencida", async (ruta, metodo) => {
    configurarSesion(usuario("operadora", { debeCambiar: true }), "aal1");
    const res = await peticion(ruta, metodo);

    expect(res.status).toBe(200);
    expect(mockNext).toHaveBeenCalledTimes(1);
  });

  it("no bloquea a quien no tiene la marca", async () => {
    configurarSesion(usuario("operadora"), "aal1");
    const res = await peticion("/consola");

    expect(res.status).toBe(200);
  });

  it("pide la clave antes de dejar entrar a quien ya tiene segundo factor en aal2", async () => {
    configurarSesion(usuario("operadora", { factor: true, debeCambiar: true }), "aal2");
    const res = await peticion("/consola");

    expect(res.headers.get("Location")).toBe("/cuenta/clave");
  });

  it("pide el código antes que la clave cuando el segundo factor sigue pendiente", async () => {
    configurarSesion(usuario("operadora", { factor: true, debeCambiar: true }), "aal1");
    const res = await peticion("/consola");

    expect(res.headers.get("Location")).toBe("/login/mfa");
  });

  it("deja llegar al código a quien debe cambiar la clave con el segundo factor pendiente", async () => {
    configurarSesion(usuario("operadora", { factor: true, debeCambiar: true }), "aal1");
    const res = await peticion("/api/auth/mfa/verificar", "POST");

    expect(res.status).toBe(200);
    expect(mockNext).toHaveBeenCalledTimes(1);
  });

  it("un administrador que debe cambiar la clave cambia primero y después enrola el factor", async () => {
    configurarSesion(usuario("admin", { debeCambiar: true }), "aal1");
    const res = await peticion("/admin");

    expect(res.headers.get("Location")).toBe("/cuenta/clave");
  });
});
