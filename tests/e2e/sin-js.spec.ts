import { expect, test } from "@playwright/test";

// Contrato de degradación progresiva: sin JavaScript las vistas SSR públicas permanecen visibles
// (opacity > 0) y operables, sin contenido oculto tras animaciones de entrada dependientes de JS.
test.use({ javaScriptEnabled: false });

const RUTAS_PUBLICAS = [
  { ruta: "/login", titulo: /Iniciar sesión/i },
  { ruta: "/estado", titulo: /Estado del servicio/i },
  { ruta: "/manual", titulo: /Manual/i },
  { ruta: "/recuperar-clave", titulo: /Recuperar contraseña/i },
  { ruta: "/pwa/sin-conexion", titulo: /Sin conexión/i },
] as const;

for (const { ruta, titulo } of RUTAS_PUBLICAS) {
  test(`renderiza ${ruta} completamente visible y legible sin JavaScript`, async ({ page }) => {
    const respuesta = await page.goto(ruta);
    expect(respuesta?.ok()).toBe(true);

    const h1 = page.locator("h1").first();
    await expect(h1).toBeVisible();
    await expect(h1).toContainText(titulo);

    const invisibles = await page.evaluate(() => {
      return Array.from(document.querySelectorAll<HTMLElement>("main, h1, form, [data-entrar]"))
        .filter((el) => {
          const estilo = getComputedStyle(el);
          return estilo.display !== "none" && Number.parseFloat(estilo.opacity) === 0;
        })
        .map((el) => el.tagName.toLowerCase());
    });
    expect(invisibles, `elementos atrapados en opacity:0 en ${ruta}`).toEqual([]);
  });
}

test("el formulario de /login conserva acción y método nativos sin JavaScript", async ({ page }) => {
  await page.goto("/login");
  const form = page.locator("form").first();
  await expect(form).toHaveAttribute("method", /post/i);
  await expect(form).toHaveAttribute("action", "/api/auth/login");
});
