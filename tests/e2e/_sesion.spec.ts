import { expect, test } from "@playwright/test";
import { iniciarSesion } from "./_sesion";

test("iniciarSesion termina al llegar a destino aunque un recurso siga pendiente", async ({ page }) => {
  test.setTimeout(7_000);

  let liberarRecurso!: () => void;
  const recursoPendiente = new Promise<void>((resolve) => {
    liberarRecurso = resolve;
  });

  await page.route("**/*", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/login") {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: `<form onsubmit="event.preventDefault(); location.href='/destino'">
          <input id="email" name="email"><input id="password" name="password">
          <button data-testid="login-submit-button">Iniciar sesión</button>
        </form>`,
      });
      return;
    }
    if (pathname === "/destino") {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: '<!doctype html><html><body><img src="/recurso-pendiente.png"></body></html>',
      });
      return;
    }
    if (pathname === "/recurso-pendiente.png") {
      await recursoPendiente;
      await route.fulfill({ status: 200, contentType: "image/png", body: Buffer.alloc(0) });
      return;
    }
    await route.continue();
  });

  try {
    await iniciarSesion(page, "tripulacion.e2e@kintumed.local", "clave-sintetica");
    expect(page.url()).toMatch(/\/destino$/);
  } finally {
    liberarRecurso();
  }
});
