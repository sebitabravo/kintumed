import { experimental_AstroContainer as AstroContainer } from "astro/container";
import type { APIContext } from "astro";
import type { User } from "@supabase/supabase-js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginPost } from "./api/auth/login";
import { POST as logoutPost, GET as logoutGet } from "./api/auth/logout";
import LoginPage from "./login.astro";
import { AVISO_NO_CLINICO } from "@/lib/aviso";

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
    mockSignInWithPassword = vi.fn();
    mockSignOut = vi.fn().mockResolvedValue({ error: null });
  });

  describe("Validación de entradas (HTTP 400 o redirección)", () => {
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

    it("rechaza campos vacíos en envío de formulario estándar redirigiendo con error", async () => {
      const formData = new FormData();
      formData.set("email", "  ");
      formData.set("password", "");

      const ctx = crearContextoForm(formData);
      const res = await loginPost(ctx);

      expect(res.status).toBe(302);
      expect(mockRedirect).toHaveBeenCalledWith("/login?error=datos_invalidos");
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it("redirige con datos_invalidos si falla la lectura de formData", async () => {
      const url = new URL("http://localhost:4321/api/auth/login");
      const request = {
        headers: new Headers({
          "content-type": "application/x-www-form-urlencoded",
        }),
        formData: vi.fn().mockRejectedValue(new Error("Form parse error")),
      };
      mockRedirect = vi.fn();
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

      await loginPost(ctx);
      expect(mockRedirect).toHaveBeenCalledWith("/login?error=datos_invalidos");
    });
  });

  describe("Fallo de credenciales (HTTP 401 o redirección)", () => {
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

    it("autentica exitosamente via JSON y retorna /consola para rol operadora", async () => {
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

    it("redirige mediante HTTP 302 al rol correspondiente cuando se envía por formulario", async () => {
      const user = crearUsuario("usr-gc", "gestor_cama");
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
  });

  describe("Control de usuarios sin rol institucional asignado", () => {
    it("rechaza login JSON con HTTP 403 y revoca sesión con signOut si el usuario no tiene rol", async () => {
      const user = crearUsuario("usr-norole");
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

    it("redirige a /login?error=sin_rol y revoca sesión con signOut si envío por formulario no tiene rol", async () => {
      const user = crearUsuario("usr-norole");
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
});

describe("/api/auth/logout", () => {
  let mockSignOut: ReturnType<typeof vi.fn>;
  let mockRedirect: ReturnType<typeof vi.fn>;

  const crearContextoLogout = (
    method = "POST",
    acceptJson = false,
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

    const request = new Request(url, {
      method,
      headers,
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

  it("POST cierra sesión y redirige a /login para peticiones estándar de navegación", async () => {
    const ctx = crearContextoLogout("POST", false);
    const res = await logoutPost(ctx);

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");
  });

  it("POST cierra sesión y retorna { ok: true } para peticiones JSON", async () => {
    const ctx = crearContextoLogout("POST", true);
    const res = await logoutPost(ctx);

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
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

describe("Página de Login (login.astro)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("renderiza el título de la página Iniciar sesión | Kintumed", async () => {
    const html = await container.renderToString(LoginPage);

    expect(html).toContain("<title>Iniciar sesión | Kintumed</title>");
  });

  it("renderiza el BannerNoClinico obligatorio (RF-21)", async () => {
    const html = await container.renderToString(LoginPage);

    expect(html).toContain('role="note"');
    expect(html).toContain(AVISO_NO_CLINICO);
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
    expect(html).toMatch(/Credenciales inválidas/i);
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

  it("no muestra el contenedor de alerta cuando no hay parámetro de error", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request("http://localhost:4321/login"),
    });

    expect(html).not.toContain('role="alert"');
  });
});
