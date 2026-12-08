import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext, MiddlewareNext } from "astro";
import type { User } from "@supabase/supabase-js";
import { onRequest } from "./middleware";
import * as serverSupabase from "./lib/supabase/server";
import * as adminSupabase from "./lib/supabase/admin";
import { COOKIE_RECUPERACION, crearSelloRecuperacion } from "./lib/supabase/sello-recuperacion";

const base64Url = (objeto: unknown): string => Buffer.from(JSON.stringify(objeto), "utf8").toString("base64url");
const accessToken = (aal: string, amr?: readonly { method: string; timestamp?: number }[]): string =>
  `${base64Url({ alg: "HS256" })}.${base64Url({ sub: "u", aal, ...(amr ? { amr } : {}) })}.firma`;

describe("onRequest: segundo factor (MFA, ASVS V4.3.1)", () => {
  let mockNext: MiddlewareNext;
  let mockGetUser: ReturnType<typeof vi.fn>;
  let mockGetSession: ReturnType<typeof vi.fn>;

  const usuario = (id: string, rol: string, verificado: boolean): User => ({
    id,
    app_metadata: { role: rol },
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: `${rol}@kintumed.local`,
    factors: verificado ? [{ id: "factor-1", status: "verified", factor_type: "totp" }] : [],
  } as unknown as User);

  const sesionCon = (
    authUser: User,
    aal: string | null,
    idSesion = authUser.id,
    amr?: readonly { method: string; timestamp?: number }[],
  ) => ({
    user: { id: idSesion },
    access_token: aal ? accessToken(aal, amr) : "no-es-jwt",
    expires_at: 1_900_000_000,
  });

  const configurarSesion = (
    authUser: User,
    aal: string | null,
    idSesion?: string,
    amr?: readonly { method: string; timestamp?: number }[],
  ) => {
    mockGetUser.mockResolvedValueOnce({ data: { user: authUser }, error: null });
    mockGetSession.mockResolvedValueOnce({ data: { session: sesionCon(authUser, aal, idSesion, amr) }, error: null });
  };

  const peticion = (
    pathname: string,
    method = "GET",
    sello?: string,
  ): { context: APIContext; respuesta: Promise<Response> } => {
    const url = new URL(`http://localhost:4321${pathname}`);
    const context = {
      url,
      request: new Request(url, { method }),
      cookies: {
        get: vi.fn((nombre: string) => nombre === COOKIE_RECUPERACION && sello ? { value: sello } : undefined),
        set: vi.fn(),
        delete: vi.fn(),
      },
      locals: {} as App.Locals,
      redirect: (destino: string, status = 302) => new Response(null, { status, headers: { Location: destino } }),
    } as unknown as APIContext;
    return { context, respuesta: onRequest(context, mockNext) as Promise<Response> };
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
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

  describe("con factor verificado y sesión aal1 (pendiente de código)", () => {
    it.each(["/consola", "/pwa", "/cuenta/mfa", "/api/bandeja", "/admin"])(
      "envía %s a la pantalla del código", async (ruta) => {
        configurarSesion(usuario("u", "operadora", true), "aal1");
        const { respuesta } = peticion(ruta);
        const res = await respuesta;
        expect(res.headers.get("Location") ?? "").toBe(ruta.startsWith("/api/") ? "" : "/login/mfa");
        expect(mockNext).not.toHaveBeenCalled();
      },
    );

    it("responde 403 mfa_requerido a la API en lugar de redirigir", async () => {
      configurarSesion(usuario("u", "operadora", true), "aal1");
      const res = await peticion("/api/bandeja").respuesta;
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "mfa_requerido" });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it("exige verificar MFA antes de cambiar contraseña en recuperación (evita insufficient_aal en GoTrue)", async () => {
      const secreto = "clave-de-prueba-suficientemente-larga";
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", secreto);
      const sello = crearSelloRecuperacion("u", Date.now() + 15 * 60_000, secreto);

      configurarSesion(usuario("u", "operadora", true), "aal1", "u", [{ method: "recovery" }]);
      const recuperacion = await peticion("/cuenta/clave", "GET", sello).respuesta;
      expect(recuperacion.headers.get("Location")).toBe("/login/mfa");
      expect(mockNext).not.toHaveBeenCalled();

      // Una vez elevada a aal2, la sesión de recuperación puede cambiar la clave pero sigue confinada.
      configurarSesion(usuario("u", "operadora", true), "aal2", "u", [{ method: "recovery" }, { method: "totp" }]);
      const cambio = await peticion("/cuenta/clave", "GET", sello).respuesta;
      expect(cambio.status).toBe(200);
      expect(mockNext).toHaveBeenCalledTimes(1);

      mockNext = vi.fn(async () => new Response("OK", { status: 200 }));
      configurarSesion(usuario("u", "operadora", true), "aal2", "u", [{ method: "recovery" }, { method: "totp" }]);
      const consola = await peticion("/consola", "GET", sello).respuesta;
      expect(consola.headers.get("Location")).toBe("/cuenta/clave?recuperacion=1");
      expect(mockNext).not.toHaveBeenCalled();
    });

    it("confina la sesión de recuperación incluso sin MFA ni cookie de sello (claim amr=recovery)", async () => {
      configurarSesion(usuario("u", "operadora", false), "aal1", "u", [{ method: "recovery" }]);
      const consola = await peticion("/consola", "GET").respuesta;
      expect(consola.headers.get("Location")).toBe("/cuenta/clave?recuperacion=1");
      expect(mockNext).not.toHaveBeenCalled();

      configurarSesion(usuario("u", "operadora", false), "aal1", "u", [{ method: "recovery" }]);
      const token = await peticion("/api/auth/token", "GET").respuesta;
      expect(token.status).toBe(403);
      expect(await token.json()).toEqual({ error: "recuperacion_clave_pendiente" });
      expect(mockNext).not.toHaveBeenCalled();

      configurarSesion(usuario("u", "operadora", false), "aal1", "u", [{ method: "recovery" }]);
      const cambio = await peticion("/cuenta/clave", "GET").respuesta;
      expect(cambio.status).toBe(200);
      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it("rechaza la API de administración con mfa_requerido antes que con rol_no_autorizado", async () => {
      configurarSesion(usuario("u", "tripulacion", true), "aal1");
      const res = await peticion("/api/admin/usuarios", "POST").respuesta;
      expect(await res.json()).toEqual({ error: "mfa_requerido" });
    });

    it("deja abierta la pantalla del código", async () => {
      configurarSesion(usuario("u", "operadora", true), "aal1");
      const res = await peticion("/login/mfa").respuesta;
      expect(res.status).toBe(200);
      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it("deja abierta la verificación del código y el cierre de sesión", async () => {
      configurarSesion(usuario("u", "operadora", true), "aal1");
      await peticion("/api/auth/mfa/verificar", "POST").respuesta;
      configurarSesion(usuario("u", "operadora", true), "aal1");
      await peticion("/logout").respuesta;
      expect(mockNext).toHaveBeenCalledTimes(2);
    });

    it("lleva a la pantalla del código desde el inicio de sesión", async () => {
      configurarSesion(usuario("u", "admin", true), "aal1");
      const res = await peticion("/login").respuesta;
      expect(res.headers.get("Location")).toBe("/login/mfa");
    });

    it("falla cerrado si la sesión no coincide con el usuario validado", async () => {
      configurarSesion(usuario("u", "operadora", true), "aal2", "otro-usuario");
      const res = await peticion("/consola").respuesta;
      expect(res.headers.get("Location")).toBe("/login/mfa");
    });
  });

  describe("con sesión aal2", () => {
    it("permite las rutas del rol", async () => {
      configurarSesion(usuario("u", "operadora", true), "aal2");
      const res = await peticion("/consola").respuesta;
      expect(res.status).toBe(200);
      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it("manda a la pantalla del código a quien ya la completó hacia /login/mfa", async () => {
      configurarSesion(usuario("u", "operadora", true), "aal2");
      const res = await peticion("/login/mfa").respuesta;
      expect(res.headers.get("Location")).toBe("/consola");
    });
  });

  describe("administrador sin factor verificado", () => {
    it("redirige las páginas de administración a la cuenta para enrolar el factor", async () => {
      configurarSesion(usuario("u", "admin", false), "aal1");
      const res = await peticion("/admin/usuarios").respuesta;
      expect(res.headers.get("Location")).toBe("/cuenta/mfa?motivo=mfa_requerido");
      expect(mockNext).not.toHaveBeenCalled();
    });

    it("responde 403 mfa_requerido a la API de administración", async () => {
      configurarSesion(usuario("u", "admin", false), "aal1");
      const res = await peticion("/api/admin/usuarios", "POST").respuesta;
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "mfa_requerido" });
    });

    it("bloquea también consola, PWA y endpoints de API al admin sin factor", async () => {
      configurarSesion(usuario("u", "admin", false), "aal1");
      expect((await peticion("/consola").respuesta).headers.get("Location")).toBe("/cuenta/mfa?motivo=mfa_requerido");

      configurarSesion(usuario("u", "admin", false), "aal1");
      expect((await peticion("/pwa").respuesta).headers.get("Location")).toBe("/cuenta/mfa?motivo=mfa_requerido");

      configurarSesion(usuario("u", "admin", false), "aal1");
      const token = await peticion("/api/auth/token").respuesta;
      expect(token.status).toBe(403);
      expect(await token.json()).toEqual({ error: "mfa_requerido" });
    });

    it("deja abierta la cuenta para dar de alta el factor", async () => {
      configurarSesion(usuario("u", "admin", false), "aal1");
      const res = await peticion("/cuenta/mfa").respuesta;
      expect(res.status).toBe(200);
      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it("deja abierta la API de alta del factor", async () => {
      configurarSesion(usuario("u", "admin", false), "aal1");
      await peticion("/api/auth/mfa/alta", "POST").respuesta;
      expect(mockNext).toHaveBeenCalledTimes(1);
    });
  });

  describe("administrador con factor verificado y sesión aal2", () => {
    it("entra a /admin", async () => {
      configurarSesion(usuario("u", "admin", true), "aal2");
      const res = await peticion("/admin").respuesta;
      expect(res.status).toBe(200);
    });
  });

  describe("sin sesión verificada en la pantalla del código", () => {
    it("redirige a /login a quien no tiene sesión", async () => {
      const res = await peticion("/login/mfa").respuesta;
      expect(res.headers.get("Location")).toBe("/login");
    });
  });

  describe("cuenta propia para todos los roles", () => {
    it.each(["operadora", "tripulacion", "admin", "auditor"])("permite /cuenta/mfa a %s", async (rol) => {
      configurarSesion(usuario("u", rol, false), "aal1");
      const res = await peticion("/cuenta/mfa").respuesta;
      expect(res.status).toBe(200);
    });
  });
});
