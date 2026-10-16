import { experimental_AstroContainer as AstroContainer } from "astro/container";
import type { APIContext } from "astro";
import type { User } from "@supabase/supabase-js";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginPost, validarOrigenPeticion } from "./api/auth/login";
import { POST as logoutPost, GET as logoutGet } from "./api/auth/logout";
import LoginPage from "./login.astro";
import LogoutPage from "./logout.astro";
import { claveCuenta } from "@/lib/login";
import { AVISO_CIERRE_SESION } from "@/lib/auth";

const auditoria = vi.hoisted(() => ({
  registrarAcceso: vi.fn(),
  resultadosRecientesLogin: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/auditoria", () => auditoria);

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
    auditoria.resultadosRecientesLogin.mockReset().mockResolvedValue([]);
  });

  afterEach(() => vi.unstubAllEnvs());

  describe("Validación de entradas (HTTP 400 o redirección)", () => {
    it("rechaza un correo con formato inválido con HTTP 400 sin consultar Supabase", async () => {
      const ctx = crearContextoJson({ email: "no-es-correo", password: "secret-password" });
      const res = await loginPost(ctx);

      expect(res.status).toBe(400);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("normaliza el correo (trim y minúsculas) antes de autenticar", async () => {
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { message: "x" } });
      const ctx = crearContextoJson({ email: "  Operadora@Kintumed.Local ", password: "secret-password" });
      await loginPost(ctx);

      expect(mockSignInWithPassword).toHaveBeenCalledWith({
        email: "operadora@kintumed.local",
        password: "secret-password",
      });
    });

    it("rechaza payload JSON sin correo con HTTP 400", async () => {
      const ctx = crearContextoJson({ password: "secret-password" });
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
      formData.set("password", "secret-password");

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
          password: "password123",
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
      formData.set("password", "password123");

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
          password: "password123",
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

    it("evalúa correctamente validarOrigenPeticion para casos same-origin y cross-origin", () => {
      const targetUrl = new URL("http://localhost:4321/api/auth/login");

      const sameOriginReq = new Request(targetUrl, {
        headers: { Origin: "http://localhost:4321" },
      });
      expect(validarOrigenPeticion(sameOriginReq, targetUrl)).toBe(true);

      const crossOriginReq = new Request(targetUrl, {
        headers: { Origin: "https://otro-dominio.com" },
      });
      expect(validarOrigenPeticion(crossOriginReq, targetUrl)).toBe(false);

      const malformedReq = new Request(targetUrl, {
        headers: { Origin: "not-a-valid-url" },
      });
      expect(validarOrigenPeticion(malformedReq, targetUrl)).toBe(false);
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
        password: "wrong-password",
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
      formData.set("password", "wrong-password");

      const ctx = crearContextoForm(formData);
      const res = await loginPost(ctx);

      expect(res.status).toBe(302);
      expect(mockRedirect).toHaveBeenCalledWith(
        "/login?error=credenciales_invalidas",
      );
    });
  });

  describe("Éxito de autenticación y redirección por rol", () => {
    it("autentica exitosamente via JSON y retorna ruta según rol tripulacion (/pwa)", async () => {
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
      expect(json.redirectUrl).toBe("/pwa");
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

    it("autentica exitosamente via JSON y retorna ruta según rol operadora (/consola)", async () => {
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
      expect(json.redirectUrl).toBe("/consola");
    });

    it("autentica exitosamente via formulario y redirige según rol gestor_cama (/consola)", async () => {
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
      expect(mockRedirect).toHaveBeenCalledWith("/consola");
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
      expect(auditoria.resultadosRecientesLogin).not.toHaveBeenCalled();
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

    it("con 4 fallos consecutivos todavía intenta autenticar", async () => {
      auditoria.resultadosRecientesLogin.mockResolvedValueOnce(Array(4).fill("rechazo"));
      mockSignInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { message: "Invalid" } });
      const res = await loginPost(crearContextoJson({ email, password: "wrong" }));

      expect(mockSignInWithPassword).toHaveBeenCalledTimes(1);
      expect(res.status).toBe(401);
    });

    it("tras 5 fallos consecutivos bloquea sin consultar Supabase y responde HTTP 429", async () => {
      auditoria.resultadosRecientesLogin.mockResolvedValueOnce(Array(5).fill("rechazo"));
      const res = await loginPost(crearContextoJson({ email, password: "valid-password" }));

      expect(res.status).toBe(429);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
      expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ accion: "login_bloqueado", resultado: "rechazo", usuarioId: null }),
      );
    });

    it("en formulario bloqueado redirige a /login?error=bloqueo_temporal", async () => {
      auditoria.resultadosRecientesLogin.mockResolvedValueOnce(Array(5).fill("rechazo"));
      const formData = new FormData();
      formData.set("email", email);
      formData.set("password", "valid-password");
      await loginPost(crearContextoForm(formData));

      expect(mockRedirect).toHaveBeenCalledWith("/login?error=bloqueo_temporal");
    });

    it("si la bitácora no está disponible no autentica a ciegas: HTTP 503", async () => {
      auditoria.resultadosRecientesLogin.mockRejectedValueOnce(new Error("sin conexión"));
      const res = await loginPost(crearContextoJson({ email, password: "valid-password" }));

      expect(res.status).toBe(503);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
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
  });
});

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

describe("login.astro (página de login)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("no renderiza el banner no clínico retirado (D-26)", async () => {
    const html = await container.renderToString(LoginPage);

    expect(html).not.toContain('role="note"');
    expect(html).not.toContain("Prototipo académico");
  });

  it("renderiza el formulario accesible con labels, inputs requeridos y botón de envío", async () => {
    const html = await container.renderToString(LoginPage);

    // Contiene formulario apuntando a /api/auth/login con método POST
    expect(html).toContain('action="/api/auth/login"');
    expect(html).toContain('method="POST"');

    // Input email accesible con su etiqueta
    expect(html).toContain('<label for="email"');
    expect(html).toMatch(/<input[^>]*id="email"/i);
    expect(html).toMatch(/<input[^>]*name="email"/i);
    expect(html).toMatch(/<input[^>]*type="email"/i);
    expect(html).toMatch(/<input[^>]*required/i);
    expect(html).toMatch(/<input[^>]*autocomplete="(username|email)"/i);

    // Input password accesible con su etiqueta
    expect(html).toContain('<label for="password"');
    expect(html).toMatch(/<input[^>]*id="password"/i);
    expect(html).toMatch(/<input[^>]*name="password"/i);
    expect(html).toMatch(/<input[^>]*type="password"/i);
    expect(html).toMatch(/<input[^>]*required/i);
    expect(html).toMatch(/<input[^>]*autocomplete="current-password"/i);

    // Botón de envío
    expect(html).toMatch(/<button[^>]*type="submit"/i);
    expect(html).toContain("Iniciar sesión");
  });

  it("muestra alerta de error cuando la URL contiene ?error=credenciales_invalidas", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request(
        "http://localhost:4321/login?error=credenciales_invalidas",
      ),
    });

    expect(html).toContain('role="alert"');
    expect(html).toMatch(/(credenciales inválidas|contraseña)/i);
  });

  it("muestra alerta de error cuando la URL contiene ?error=datos_invalidos", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request(
        "http://localhost:4321/login?error=datos_invalidos",
      ),
    });

    expect(html).toContain('role="alert"');
    expect(html).toMatch(/(correo|contraseña|datos)/i);
  });

  it.each([
    [
      "bloqueo_temporal",
      "Demasiados intentos fallidos. Su cuenta quedó bloqueada temporalmente; intente en 15 minutos.",
    ],
    ["servicio_no_disponible", "No se pudo registrar el acceso. Intente nuevamente en unos minutos."],
  ])("muestra alerta de error cuando la URL contiene ?error=%s", async (codigo, mensaje) => {
    const html = await container.renderToString(LoginPage, {
      request: new Request(`http://localhost:4321/login?error=${codigo}`),
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain(mensaje);
  });

  it("muestra alerta de error cuando la URL contiene ?error=sin_rol", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request(
        "http://localhost:4321/login?error=sin_rol",
      ),
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain(
      "Su cuenta no posee un rol institucional asignado. Contacte al administrador.",
    );
  });

  it("muestra alerta de error cuando la URL contiene ?error=origen_invalido (CSRF)", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request(
        "http://localhost:4321/login?error=origen_invalido",
      ),
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain("Solicitud rechazada por seguridad");
  });

  it("no muestra el contenedor de alerta cuando no hay parámetro de error", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request("http://localhost:4321/login"),
    });

    expect(html).not.toContain('role="alert"');
  });
});

describe("logout.astro (confirmación de cierre de sesión)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("muestra el aviso de registros sin sincronizar", async () => {
    const html = await container.renderToString(LogoutPage);

    expect(html).not.toContain("Prototipo académico");
    expect(html).toContain(AVISO_CIERRE_SESION);
  });

  it("exige una acción explícita: formulario POST con confirmar=si y opción de volver", async () => {
    const html = await container.renderToString(LogoutPage);

    expect(html).toMatch(/<form[^>]*action="\/api\/auth\/logout"[^>]*method="POST"/);
    expect(html).toMatch(/<input[^>]*type="hidden"[^>]*name="confirmar"[^>]*value="si"/);
    expect(html).toContain("Cerrar sesión");
    expect(html).toContain('href="/"');
  });
});
