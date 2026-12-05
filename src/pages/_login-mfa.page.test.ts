import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import LoginMfaPage from "./login/mfa.astro";

describe("login/mfa.astro (segundo factor del login)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("envía el código a /api/auth/mfa/verificar con un campo pensado para códigos de un solo uso", async () => {
    const html = await container.renderToString(LoginMfaPage, {
      request: new Request("http://localhost:4321/login/mfa"),
    });

    expect(html).toContain('action="/api/auth/mfa/verificar"');
    expect(html).toMatch(/<input[^>]*name="codigo"/);
    expect(html).toMatch(/<input[^>]*inputmode="numeric"/);
    expect(html).toMatch(/<input[^>]*autocomplete="one-time-code"/);
    expect(html).toMatch(/<input[^>]*maxlength="6"/);
    expect(html).toContain("Verificación en dos pasos");
  });

  it("muestra el código incorrecto en una alerta accesible", async () => {
    const html = await container.renderToString(LoginMfaPage, {
      request: new Request("http://localhost:4321/login/mfa?error=codigo_invalido"),
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain("no es válido");
  });

  it("indica cuántos minutos dura el bloqueo cuando hay demasiados intentos", async () => {
    const html = await container.renderToString(LoginMfaPage, {
      request: new Request("http://localhost:4321/login/mfa?error=bloqueo_temporal"),
    });

    expect(html).toContain("intente en 15 minutos");
  });

  it("ofrece cerrar la sesión por si el usuario no puede completar el código", async () => {
    const html = await container.renderToString(LoginMfaPage, {
      request: new Request("http://localhost:4321/login/mfa"),
    });

    expect(html).toContain('action="/api/auth/logout"');
    expect(html).toMatch(/<input[^>]*name="confirmar"[^>]*value="si"/);
  });
});
