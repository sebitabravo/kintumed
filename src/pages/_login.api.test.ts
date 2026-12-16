import type { APIContext } from "astro";
import type { User } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginPost } from "./api/auth/login";
import { claveCuenta } from "@/lib/login";

const auditoria = vi.hoisted(() => ({
  registrarAcceso: vi.fn(),
}));

const bloqueo = vi.hoisted(() => ({
  reservarIntentoLogin: vi.fn(),
  confirmarExitoLogin: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/auditoria", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase/auditoria")>()),
  ...auditoria,
}));
vi.mock("@/lib/supabase/bloqueo", () => bloqueo);

const CLAVE_DE_PRUEBA = "<clave-de-prueba>";
const CLAVE_INCORRECTA_DE_PRUEBA = "<clave-incorrecta-de-prueba>";

describe("POST /api/auth/login", () => {
  let mockSignInWithPassword: ReturnType<typeof vi.fn>;
  let mockSignOut: ReturnType<typeof vi.fn>;
  let mockRedirect: ReturnType<typeof vi.fn>;

  const crearUsuario = (id: string, rol?: string): User => ({
    id,
    app_metadata: rol ? { role: rol } : {},
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: `${rol ?? "test"}@kintumed.local`,
  });

  const crearContextoJson = (body: Record<string, unknown>): APIContext => {
    mockRedirect = vi.fn((destino: string, status = 302) => {
      return new Response(null, {
        status,
        headers: { Location: destino },
      });
    });

    const url = new URL("http://localhost:4321/api/auth/login");
    const request = new Request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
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
            signInWithPassword: mockSignInWithPassword,
            signOut: mockSignOut,
          },
        },
        user: null,
      },
      redirect: mockRedirect,
    } as unknown as APIContext;
  };

  const crearContextoForm = (formData: FormData): APIContext => {
    mockRedirect = vi.fn((destino: string, status = 302) => {
      return new Response(null, {
        status,
        headers: { Location: destino },
      });
    });

    const url = new URL("http://localhost:4321/api/auth/login");
    const request = new Request(url, {
      method: "POST",
      body: formData,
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
            signInWithPassword: mockSignInWithPassword,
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
    vi.stubEnv("AUDIT_HMAC_KEY", "<clave-hmac-de-prueba>");
    mockSignInWithPassword = vi.fn();
    mockSignOut = vi.fn().mockResolvedValue({ error: null });
    auditoria.registrarAcceso.mockReset().mockResolvedValue(undefined);
    bloqueo.reservarIntentoLogin.mockReset().mockResolvedValue(true);
    bloqueo.confirmarExitoLogin.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  describe("Indisponibilidad de Supabase Auth", () => {
    it.each([0, 504])("responde 503 y audita el intento cuando Auth devuelve estado %i", async (status) => {
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { status } });
      const respuesta = await loginPost(
        crearContextoJson({ email: "operadora@kintumed.local", password: CLAVE_DE_PRUEBA }),
      );

      expect(respuesta.status).toBe(503);
      expect(bloqueo.reservarIntentoLogin).toHaveBeenCalledTimes(1);
      expect(bloqueo.confirmarExitoLogin).not.toHaveBeenCalled();
      expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ accion: "login", resultado: "rechazo", usuarioId: null }),
      );
    });

    it("redirige el formulario a servicio no disponible si Auth rechaza la promesa", async () => {
      mockSignInWithPassword.mockRejectedValueOnce(new Error("sin conexión"));
      const formulario = new FormData();
      formulario.set("email", "operadora@kintumed.local");
      formulario.set("password", CLAVE_DE_PRUEBA);

      const respuesta = await loginPost(crearContextoForm(formulario));

      expect(respuesta.headers.get("Location")).toBe("/login?error=servicio_no_disponible");
    });
  });

  describe("Bloqueo por intentos (CU-01, D-38)", () => {
    const CUENTA = claveCuenta("operadora@kintumed.local", "<clave-hmac-de-prueba>");

    it("responde 429 y audita login_bloqueado sin consultar Supabase Auth", async () => {
      bloqueo.reservarIntentoLogin.mockResolvedValueOnce(false);
      const res = await loginPost(
        crearContextoJson({ email: "operadora@kintumed.local", password: CLAVE_DE_PRUEBA }),
      );

      expect(res.status).toBe(429);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
      expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ accion: "login_bloqueado", resultado: "rechazo", recurso: CUENTA }),
      );
    });

    it("reserva el intento en la base antes de autenticar", async () => {
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user: crearUsuario("u-1", "operadora") }, error: null });
      await loginPost(crearContextoJson({ email: "operadora@kintumed.local", password: CLAVE_DE_PRUEBA }));

      expect(bloqueo.reservarIntentoLogin).toHaveBeenCalledWith(expect.anything(), CUENTA, expect.any(Date));
      expect(bloqueo.reservarIntentoLogin.mock.invocationCallOrder[0]).toBeLessThan(
        mockSignInWithPassword.mock.invocationCallOrder[0],
      );
    });

    it("confirma el éxito en la base tras autenticar", async () => {
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user: crearUsuario("u-1", "operadora") }, error: null });
      await loginPost(crearContextoJson({ email: "operadora@kintumed.local", password: CLAVE_DE_PRUEBA }));

      expect(bloqueo.confirmarExitoLogin).toHaveBeenCalledWith(expect.anything(), CUENTA);
    });

    it("revoca la sesión y responde 503 si no puede confirmar el éxito", async () => {
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user: crearUsuario("u-1", "operadora") }, error: null });
      bloqueo.confirmarExitoLogin.mockRejectedValueOnce(new Error("sin conexión"));

      const res = await loginPost(
        crearContextoJson({ email: "operadora@kintumed.local", password: CLAVE_DE_PRUEBA }),
      );

      expect(res.status).toBe(503);
      expect(mockSignOut).toHaveBeenCalledTimes(1);
    });

    it("no confirma el éxito cuando la contraseña es incorrecta", async () => {
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { message: "credenciales" } });
      await loginPost(crearContextoJson({ email: "operadora@kintumed.local", password: CLAVE_INCORRECTA_DE_PRUEBA }));

      expect(bloqueo.confirmarExitoLogin).not.toHaveBeenCalled();
    });

    it("responde 503 y no autentica si el contador de bloqueo no responde", async () => {
      bloqueo.reservarIntentoLogin.mockRejectedValueOnce(new Error("sin conexión"));
      const res = await loginPost(
        crearContextoJson({ email: "operadora@kintumed.local", password: CLAVE_DE_PRUEBA }),
      );

      expect(res.status).toBe(503);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });
  });

  describe("Validación de entradas (HTTP 400 o redirección)", () => {
    it("rechaza un correo con formato inválido con HTTP 400 sin consultar Supabase", async () => {
      const ctx = crearContextoJson({ email: "no-es-correo", password: CLAVE_DE_PRUEBA });
      const res = await loginPost(ctx);

      expect(res.status).toBe(400);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("normaliza el correo (trim y minúsculas) antes de autenticar", async () => {
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { message: "x" } });
      const ctx = crearContextoJson({ email: "  Operadora@Kintumed.Local ", password: CLAVE_DE_PRUEBA });
      await loginPost(ctx);

      expect(mockSignInWithPassword).toHaveBeenCalledWith({
        email: "operadora@kintumed.local",
        password: CLAVE_DE_PRUEBA,
      });
    });

    it("rechaza payload JSON sin correo con HTTP 400", async () => {
      const ctx = crearContextoJson({ password: CLAVE_DE_PRUEBA });
      const res = await loginPost(ctx);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBeDefined();
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("rechaza payload JSON sin contraseña con HTTP 400", async () => {
      const ctx = crearContextoJson({ email: "operadora@kintumed.local" });
      const res = await loginPost(ctx);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBeDefined();
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("rechaza payload JSON malformado con HTTP 400", async () => {
      const url = new URL("http://localhost:4321/api/auth/login");
      const request = new Request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: "{ malformed json",
      });
      const ctx = {
        url,
        request,
        cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
        locals: {
          supabase: {
            auth: {
              signInWithPassword: mockSignInWithPassword,
              signOut: mockSignOut,
            },
          },
          user: null,
        },
        redirect: vi.fn(),
      } as unknown as APIContext;

      const res = await loginPost(ctx);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe("Formato JSON inválido");
    });

    it("redirige a /login?error=datos_invalidos si falta el correo en formulario", async () => {
      const formData = new FormData();
      formData.set("password", CLAVE_DE_PRUEBA);

      const ctx = crearContextoForm(formData);
      const res = await loginPost(ctx);

      expect(res.status).toBe(302);
      expect(mockRedirect).toHaveBeenCalledWith(
        "/login?error=datos_invalidos",
      );
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("redirige a /login?error=datos_invalidos si falta la contraseña en formulario", async () => {
      const formData = new FormData();
      formData.set("email", "operadora@kintumed.local");

      const ctx = crearContextoForm(formData);
      const res = await loginPost(ctx);

      expect(res.status).toBe(302);
      expect(mockRedirect).toHaveBeenCalledWith(
        "/login?error=datos_invalidos",
      );
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });
  });

  describe("Protección contra Login CSRF (validarOrigenPeticion)", () => {
    it("rechaza payload JSON con Origin de sitio externo malicioso con HTTP 403", async () => {
      const url = new URL("http://localhost:4321/api/auth/login");
      const request = new Request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://sitio-malicioso.com",
        },
        body: JSON.stringify({
          email: "operadora@kintumed.local",
          password: CLAVE_DE_PRUEBA,
        }),
      });
      const ctx = {
        url,
        request,
        cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
        locals: {
          supabase: {
            auth: {
              signInWithPassword: mockSignInWithPassword,
              signOut: mockSignOut,
            },
          },
          user: null,
        },
        redirect: vi.fn(),
      } as unknown as APIContext;

      const res = await loginPost(ctx);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toContain("CSRF");
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("rechaza formulario con Origin de sitio externo redirigiendo a /login?error=origen_invalido", async () => {
      const formData = new FormData();
      formData.set("email", "operadora@kintumed.local");
      formData.set("password", CLAVE_DE_PRUEBA);

      mockRedirect = vi.fn((destino: string, status = 302) => {
        return new Response(null, { status, headers: { Location: destino } });
      });

      const url = new URL("http://localhost:4321/api/auth/login");
      const request = new Request(url, {
        method: "POST",
        headers: {
          Origin: "https://hacker.org",
        },
        body: formData,
      });

      const ctx = {
        url,
        request,
        cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
        locals: {
          supabase: {
            auth: {
              signInWithPassword: mockSignInWithPassword,
              signOut: mockSignOut,
            },
          },
          user: null,
        },
        redirect: mockRedirect,
      } as unknown as APIContext;

      const res = await loginPost(ctx);
      expect(res.status).toBe(302);
      expect(mockRedirect).toHaveBeenCalledWith("/login?error=origen_invalido");
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("rechaza petición con Referer de sitio externo", async () => {
      const url = new URL("http://localhost:4321/api/auth/login");
      const request = new Request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Referer: "https://evil-phishing.com/page",
        },
        body: JSON.stringify({
          email: "operadora@kintumed.local",
          password: CLAVE_DE_PRUEBA,
        }),
      });

      const ctx = {
        url,
        request,
        cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
        locals: {
          supabase: {
            auth: {
              signInWithPassword: mockSignInWithPassword,
              signOut: mockSignOut,
            },
          },
          user: null,
        },
        redirect: vi.fn(),
      } as unknown as APIContext;

      const res = await loginPost(ctx);
      expect(res.status).toBe(403);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

  });

  describe("Errores de autenticación (HTTP 401 o redirección)", () => {
    it("devuelve HTTP 401 para JSON con credenciales inválidas", async () => {
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: { message: "Invalid login credentials", status: 400 },
      });

      const ctx = crearContextoJson({
        email: "operadora@kintumed.local",
        password: CLAVE_INCORRECTA_DE_PRUEBA,
      });
      const res = await loginPost(ctx);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toBe("Credenciales inválidas");
    });

    it("redirige a /login?error=credenciales_invalidas en formulario con credenciales inválidas", async () => {
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: { message: "Invalid login credentials", status: 400 },
      });

      const formData = new FormData();
      formData.set("email", "operadora@kintumed.local");
      formData.set("password", CLAVE_INCORRECTA_DE_PRUEBA);

      const ctx = crearContextoForm(formData);
      const res = await loginPost(ctx);

      expect(res.status).toBe(302);
      expect(mockRedirect).toHaveBeenCalledWith(
        "/login?error=credenciales_invalidas",
      );
    });
  });

  describe("Éxito de autenticación y redirección por rol", () => {
    it("autentica exitosamente via JSON y retorna ruta según rol tripulacion (/pwa/atenciones)", async () => {
      const user = crearUsuario("usr-trip", "tripulacion");
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user, session: { access_token: "tok" } },
        error: null,
      });

      const ctx = crearContextoJson({
        email: "tripulacion@kintumed.local",
        password: "valid-password",
      });
      const res = await loginPost(ctx);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(json.redirectUrl).toBe("/pwa/atenciones");
    });

    it("autentica exitosamente via JSON y retorna ruta según rol admin (/admin)", async () => {
      const user = crearUsuario("usr-admin", "admin");
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user, session: { access_token: "tok" } },
        error: null,
      });

      const ctx = crearContextoJson({
        email: "admin@kintumed.local",
        password: "valid-password",
      });
      const res = await loginPost(ctx);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(json.redirectUrl).toBe("/admin");
    });

    it("autentica exitosamente via JSON y retorna ruta según rol operadora (/consola/solicitudes)", async () => {
      const user = crearUsuario("usr-op", "operadora");
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user, session: { access_token: "tok" } },
        error: null,
      });

      const ctx = crearContextoJson({
        email: "operadora@kintumed.local",
        password: "valid-password",
      });
      const res = await loginPost(ctx);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(json.redirectUrl).toBe("/consola/solicitudes");
    });

    it("autentica exitosamente via formulario y redirige según rol gestor_cama (/consola/cama)", async () => {
      const user = crearUsuario("usr-gestor", "gestor_cama");
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user, session: { access_token: "tok" } },
        error: null,
      });

      const formData = new FormData();
      formData.set("email", "gestor@kintumed.local");
      formData.set("password", "valid-password");

      const ctx = crearContextoForm(formData);
      const res = await loginPost(ctx);

      expect(res.status).toBe(302);
      expect(mockRedirect).toHaveBeenCalledWith("/consola/cama");
    });

    it("revoca sesión y retorna 403 Forbidden cuando el usuario autenticado no posee rol institucional en JSON", async () => {
      const user = crearUsuario("usr-sin-rol", undefined);
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user, session: { access_token: "tok" } },
        error: null,
      });

      const ctx = crearContextoJson({
        email: "norole@kintumed.local",
        password: "valid-password",
      });
      const res = await loginPost(ctx);

      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe("Usuario sin rol institucional asignado");
    });

    it("revoca sesión y redirige a /login?error=sin_rol cuando el usuario autenticado no posee rol institucional en formulario", async () => {
      const user = crearUsuario("usr-sin-rol", undefined);
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user, session: { access_token: "tok" } },
        error: null,
      });

      const formData = new FormData();
      formData.set("email", "norole@kintumed.local");
      formData.set("password", "valid-password");

      const ctx = crearContextoForm(formData);
      const res = await loginPost(ctx);

      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(res.status).toBe(302);
      expect(mockRedirect).toHaveBeenCalledWith("/login?error=sin_rol");
    });
  });

  describe("Auditoría del acceso y bloqueo temporal (Informe 2, CU-01)", () => {
    const email = "operadora@kintumed.local";

    it.each(["ausente", "vacía"]) ("falla cerrado si la clave HMAC está %s", async (estado) => {
      if (estado === "ausente") {
        delete process.env.AUDIT_HMAC_KEY;
      } else {
        vi.stubEnv("AUDIT_HMAC_KEY", "");
      }
      // Este valor es un marcador de prueba, no una credencial.
      const res = await loginPost(crearContextoJson({ email, password: "marcador-no-es-credencial" }));

      expect(res.status).toBe(503);
      expect(bloqueo.reservarIntentoLogin).not.toHaveBeenCalled();
      expect(auditoria.registrarAcceso).not.toHaveBeenCalled();
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("registra el login exitoso con usuario, cuenta seudonimizada, IP y navegador", async () => {
      const user = crearUsuario("usr-op", "operadora");
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user, session: {} }, error: null });
      const ctx = crearContextoJson({ email, password: "valid-password" });
      Object.assign(ctx, { clientAddress: "203.0.113.7" });
      ctx.request.headers.set("user-agent", "navegador-sintetico");

      const res = await loginPost(ctx);

      expect(res.status).toBe(200);
      expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          usuarioId: "usr-op",
          accion: "login",
          recurso: claveCuenta(email, "<clave-hmac-de-prueba>"),
          resultado: "exito",
          ip: "203.0.113.7",
          userAgent: "navegador-sintetico",
        }),
      );
    });

    it("registra el intento fallido sin usuario_id (Tabla 62)", async () => {
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { message: "Invalid" } });
      await loginPost(crearContextoJson({ email, password: "wrong" }));

      expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ usuarioId: null, accion: "login", resultado: "rechazo" }),
      );
    });

    it("registra como rechazo el ingreso de una cuenta sin rol (inactiva) y revoca la sesión", async () => {
      const user = crearUsuario("usr-inactivo", undefined);
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user, session: {} }, error: null });
      const res = await loginPost(crearContextoJson({ email, password: "valid-password" }));

      expect(res.status).toBe(403);
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ usuarioId: null, resultado: "rechazo" }),
      );
    });

    it("si no se puede auditar un login exitoso revoca la sesión y redirige con servicio_no_disponible", async () => {
      const user = crearUsuario("usr-op", "operadora");
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user, session: {} }, error: null });
      auditoria.registrarAcceso.mockRejectedValueOnce(new Error("insert falló"));
      const formData = new FormData();
      formData.set("email", email);
      formData.set("password", "valid-password");
      await loginPost(crearContextoForm(formData));

      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(mockRedirect).toHaveBeenCalledWith("/login?error=servicio_no_disponible");
    });

    it("no bloquea por IP compartida (NAT del HHHA, D-53) cuando distintas cuentas inician sesión seguidas", async () => {
      for (let i = 0; i < 35; i += 1) {
        const emailUsuario = `operadora${i}@kintumed.local`;
        const user = crearUsuario(`usr-op-${i}`, "operadora");
        mockSignInWithPassword.mockResolvedValueOnce({ data: { user, session: {} }, error: null });
        const ctx = crearContextoJson({ email: emailUsuario, password: "valid-password" });
        Object.assign(ctx, { clientAddress: "198.51.100.10" });

        const res = await loginPost(ctx);
        expect(res.status).toBe(200);
      }
    });
  });
});
