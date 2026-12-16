import { expect, test } from "@playwright/test";

test("el login despierta el servicio mientras la persona escribe su clave", async ({ page }) => {
  const sonda = page.waitForRequest((solicitud) => new URL(solicitud.url()).pathname === "/api/health");
  await page.goto("/login");

  expect((await sonda).method()).toBe("GET");
});

test("el login sigue disponible si la sonda de salud falla", async ({ page }) => {
  const errores: Error[] = [];
  page.on("pageerror", (error) => errores.push(error));
  const sondaFallida = page.waitForEvent("requestfailed", (solicitud) => solicitud.url().endsWith("/api/health"));
  await page.route("**/api/health", (ruta) => ruta.abort());
  await page.goto("/login");
  await sondaFallida;

  await expect(page.getByTestId("login-submit-button")).toBeEnabled();
  expect(errores).toEqual([]);
});
