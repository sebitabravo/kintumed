import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AVISO_NO_CLINICO } from "@/lib/aviso";
import LoginPage from "./login.astro";

const auditoria = vi.hoisted(() => ({
  registrarAcceso: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/auditoria", () => auditoria);

describe("login.astro (página de login)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("renderiza el aviso no clínico restituido por D-122 (RF-21)", async () => {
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
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('focus-visible:ring-focus');
    expect(html).toMatch(
      /<div[^>]*class="[^"]*focus-visible:ring-focus[^"]*"[^>]*data-testid="login-error-alert"/,
    );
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

  it("indica cómo continuar tras rechazar una solicitud de origen no verificado", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request("http://localhost:4321/login?error=origen_invalido"),
    });

    expect(html).toContain("Recargue la página e inténtelo nuevamente.");
  });

  it("muestra el estado de carga al enviar el formulario", async () => {
    const html = await container.renderToString(LoginPage);

    expect(html).toContain("Iniciando sesión…");
    expect(html).toContain("data-spinner-envio");
    expect(html).toContain("animate-spin");
    expect(html).toContain("disabled:bg-muted");
  });

  it("no muestra el contenedor de alerta cuando no hay parámetro de error", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request("http://localhost:4321/login"),
    });

    expect(html).not.toContain('role="alert"');
  });

  it("ofrece recuperación de contraseña y confirma el cambio al volver al login", async () => {
    const base = await container.renderToString(LoginPage, {
      request: new Request("http://localhost:4321/login"),
    });
    const confirmacion = await container.renderToString(LoginPage, {
      request: new Request("http://localhost:4321/login?aviso=clave_restablecida"),
    });

    expect(base).toContain('href="/recuperar-clave"');
    expect(base).toContain("¿Olvidó su contraseña?");
    expect(confirmacion).toContain("La contraseña se actualizó. Inicie sesión con su nueva contraseña.");
  });

  it("aplica tokens de diseño y objetivos accesibles a los controles de acceso", async () => {
    const html = await container.renderToString(LoginPage);

    // Plan T2/S2 y D-112: el port Hanami reemplaza fondo-puntos por el asanoha decorativo propio,
    // en currentColor/tokens, solo en el login.
    expect(html).toContain("data-asanoha");
    expect(html).toContain("aria-hidden=\"true\"");
    expect(html).toContain("lg:min-h-[var(--height-auth-card)]");
    expect(html).toContain("min-h-screen");
    expect(html).toContain("justify-center");
    expect(html).toContain("max-w-sm");
    expect(html).toContain("text-base");
    expect(html).toContain("min-h-11");
    expect(html).toContain("border-input-border");
    expect(html).toContain("focus-visible:ring-2");
    expect(html).toContain("focus-visible:ring-focus");
  });

  it("muestra una cabecera compacta y deja la presentación extensa para escritorio", async () => {
    const html = await container.renderToString(LoginPage);

    expect(html).toMatch(/<div[^>]*class="[^"]*lg:flex-col[^"]*"[^>]*>[\s\S]*?data-simbolo-ruta="login"/);
    expect(html).toMatch(/<div[^>]*class="[^"]*hidden[^"]*lg:block[^"]*"[^>]*>[\s\S]*?Cada traslado/);
  });

  it("permite que la tarjeta se reduzca al ancho disponible", async () => {
    const html = await container.renderToString(LoginPage);

    expect(html).toMatch(/<div[^>]*class="(?=[^"]*w-full)(?=[^"]*min-w-0)[^"]*"/);
    expect(html).not.toContain("Traslados de pacientes");
  });

  it("usa el acento semántico del token de alerta en el icono decorativo", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request("http://localhost:4321/login?error=credenciales_invalidas"),
    });

    expect(html).toContain("text-alert-accent");
  });

  it("incluye botón accesible de visibilidad de contraseña con objetivo de 44 px y marca Hanami", async () => {
    const html = await container.renderToString(LoginPage);

    expect(html).toContain('data-testid="password-toggle-button"');
    expect(html).toContain('aria-label="Mostrar contraseña"');
    expect(html).toContain("size-11");
    expect(html).toContain('data-simbolo-ruta="login"');
  });

  it("porta la tarjeta Hanami: panel de marca, título revelado y asanoha decorativo (T2/S2, D-112)", async () => {
    const html = await container.renderToString(LoginPage);

    // Entrada escalonada y sombra de tarjeta del sistema Hanami.
    expect(html).toContain("bloque bloque-1");
    expect(html).toContain("sombra-suave");
    // Jerarquía del título revelado.
    expect(html).toContain("titulo-revela");
    expect(html).toContain("data-revelar");
    // Panel de marca en navy con asanoha claro sobre el lavado tinta.
    expect(html).toContain("bg-navy");
    expect(html).toContain('data-asanoha="tinta"');
    expect(html).toContain('data-asanoha="claro"');
  });

  it("delimita el aviso de error con el borde de acento del grupo alerta (T2/S2)", async () => {
    const html = await container.renderToString(LoginPage, {
      request: new Request(
        "http://localhost:4321/login?error=credenciales_invalidas",
      ),
    });

    expect(html).toContain("border-alert-accent");
    expect(html).toContain("bg-alert-background");
  });
});
