// Navegación de la tripulación entre Inicio y Ayuda en el teléfono. Datos sintéticos.
import pg from "pg";
import { expect, test } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

let cuenta: UsuarioSintetico;

test.beforeAll(async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  cuenta = await asegurarUsuarioSintetico(db, {
    correo: "tripulacion.manual-inicio.e2e@kintumed.local",
    rol: "tripulacion",
    nombre: "Cuenta sintética tripulación",
    cargo: "Cuenta de prueba",
  });
  await db.end();
});

test.use({ viewport: { width: 384, height: 770 } });

test("desde Ayuda vuelve a las atenciones, también en la segunda visita", async ({ page }) => {
  await iniciarSesion(page, cuenta.correo, cuenta.clave);

  for (const visita of [1, 2]) {
    await test.step(`visita ${visita}`, async () => {
      await page.locator("[data-barra-movil]").getByRole("link", { name: "Ayuda" }).click();
      await expect(page.getByRole("heading", { level: 1, name: /Manual de usuario/ })).toBeVisible();
      await page.getByRole("link", { name: "Volver al inicio", exact: true }).click();
      await expect(page).toHaveURL(/\/pwa\/atenciones$/);
    });
  }
});

test("sin sesión, Volver al inicio lleva a la portada", async ({ page }) => {
  await page.goto("/manual");
  await page.getByRole("link", { name: "Volver al inicio", exact: true }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByRole("link", { name: /Iniciar sesión/ })).toBeVisible();
});

test("los cuatro accesos de la barra inferior miden lo mismo", async ({ page }) => {
  await iniciarSesion(page, cuenta.correo, cuenta.clave);

  for (const ancho of [320, 384, 430]) {
    await page.setViewportSize({ width: ancho, height: 770 });
    const cajas = await page.locator("[data-barra-movil] a").evaluateAll((enlaces) =>
      enlaces.map((enlace) => {
        const { width, height } = enlace.getBoundingClientRect();
        return { ancho: Math.round(width), alto: Math.round(height) };
      }));
    expect(cajas).toHaveLength(4);
    for (const caja of cajas) {
      expect(Math.abs(caja.ancho - cajas[0]!.ancho)).toBeLessThanOrEqual(1);
      expect(caja.ancho).toBeGreaterThanOrEqual(44);
      expect(caja.alto).toBe(cajas[0]!.alto);
    }
  }
});

test("la pestaña tocada se marca antes de que responda el servidor", async ({ page }) => {
  await iniciarSesion(page, cuenta.correo, cuenta.clave);
  let liberar = (): void => undefined;
  const espera = new Promise<void>((resolver) => { liberar = resolver; });
  await page.route("**/cuenta", async (ruta) => {
    await espera;
    await ruta.continue();
  });

  const miCuenta = page.locator("[data-barra-movil]").getByRole("link", { name: "Mi cuenta" });
  await miCuenta.click();
  await expect(miCuenta).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/\/pwa\/atenciones$/);
  liberar();
  await expect(page).toHaveURL(/\/cuenta$/);
});

test("la pantalla cambia al tocar, con su título, y el contenido llega visible", async ({ page }) => {
  await iniciarSesion(page, cuenta.correo, cuenta.clave);
  let liberar = (): void => undefined;
  const espera = new Promise<void>((resolver) => { liberar = resolver; });
  await page.route("**/cuenta", async (ruta) => {
    await espera;
    await ruta.continue();
  });
  // Se mide dentro del intercambio: es el primer cuadro que ve la persona.
  await page.evaluate(() => {
    document.addEventListener("astro:after-swap", () => {
      const bloques = Array.from(document.querySelectorAll("main .bloque, main [data-entrar]"));
      document.body.dataset.opacidades = bloques.map((bloque) => getComputedStyle(bloque).opacity).join();
    });
  });

  await page.locator("[data-barra-movil]").getByRole("link", { name: "Mi cuenta" }).click();
  await expect(page.locator("[data-esqueleto]")).toBeVisible();
  await expect(page.locator("[data-esqueleto-titulo]")).toHaveText("Mi cuenta");
  await expect(page.locator("#contenido")).toHaveAttribute("aria-busy", "true");
  liberar();

  await expect(page.getByRole("heading", { level: 1, name: "Mi cuenta" })).toBeVisible();
  await expect(page.locator("[data-esqueleto]")).toBeHidden();
  await expect(page.locator("#contenido")).not.toHaveAttribute("aria-busy");
  expect(await page.evaluate(() => document.body.dataset.opacidades)).toMatch(/^1(,1)*$/);
});

test("una dirección inexistente muestra la página 404 también sin sesión", async ({ page }) => {
  const respuesta = await page.goto("/no-existe");
  expect(respuesta?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
});

test("con señal pero sin datos muestra la copia guardada en vez de quedarse cargando", async ({ page }) => {
  await iniciarSesion(page, cuenta.correo, cuenta.clave);
  await page.goto("/cuenta");
  // El caché de páginas lo llena el Service Worker; aquí se simula su contenido para no depender de su activación.
  await page.evaluate(async () => {
    const html = await (await fetch("/pwa/atenciones")).text();
    const cache = await caches.open("kintumed-pwa-paginas-prueba");
    await cache.put(`${location.origin}/pwa/atenciones`, new Response(html, { headers: { "Content-Type": "text/html" } }));
  });
  await page.route("**/pwa/atenciones", () => new Promise<void>(() => undefined));

  await page.locator("[data-barra-movil]").getByRole("link", { name: "Inicio" }).click();
  await expect(page.locator("[data-esqueleto]")).toBeVisible();

  await expect(page).toHaveURL(/\/pwa\/atenciones$/, { timeout: 7000 });
  await expect(page.getByRole("heading", { level: 1, name: "Atenciones asignadas" })).toBeVisible();
  await expect(page.locator("[data-esqueleto]")).toBeHidden();
  await expect(page.getByText("se muestra la última copia guardada")).toBeVisible();
});

test("sin respuesta ni copia devuelve la pantalla anterior y avisa", async ({ page }) => {
  await iniciarSesion(page, cuenta.correo, cuenta.clave);
  await page.route("**/cuenta", () => new Promise<void>(() => undefined));

  await page.locator("[data-barra-movil]").getByRole("link", { name: "Mi cuenta" }).click();
  await expect(page.locator("[data-esqueleto]")).toBeVisible();

  await expect(page.locator("[data-esqueleto]")).toBeHidden({ timeout: 10_000 });
  await expect(page.getByText("El servidor no responde.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Atenciones asignadas" })).toBeVisible();
  await expect(page.locator("[data-barra-movil]").getByRole("link", { name: "Inicio" })).toHaveAttribute("aria-current", "page");
});
