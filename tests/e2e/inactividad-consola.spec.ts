import pg from "pg";
import { expect, test } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion } from "./_sesion";

// Cierre por inactividad en la consola (estaciones compartidas). Datos sintéticos.
// Se usa page.clock: el reloj falso corre antes de iniciar sesión para que el temporizador de la página sea falso.
const CORREO_OPERADORA = "operadora-inactividad.e2e@kintumed.local";
const CORREO_TRIPULACION = "tripulacion-inactividad.e2e@kintumed.local";
const MINUTO = 60_000;

let db: pg.Client;
let operadora: { clave: string; correo: string };
let tripulacion: { clave: string; correo: string };

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  operadora = await asegurarUsuarioSintetico(db, {
    correo: CORREO_OPERADORA,
    rol: "operadora",
    nombre: "Operadora sintética inactividad E2E",
    cargo: "Operadora de prueba",
  });
  tripulacion = await asegurarUsuarioSintetico(db, {
    correo: CORREO_TRIPULACION,
    rol: "tripulacion",
    nombre: "Tripulación sintética inactividad E2E",
    cargo: "Tripulación de prueba",
  });
});

test.afterAll(async () => {
  await db.end();
});

test("la consola avisa a los 30 min y cierra la sesión si nadie responde", async ({ page }) => {
  await page.clock.install({ time: new Date() });
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await expect(page).toHaveURL(/\/consola/);

  await page.clock.fastForward(30 * MINUTO);
  const aviso = page.getByRole("alertdialog", { name: "Sesión por cerrarse" });
  await expect(aviso).toBeVisible();
  await expect(aviso.getByRole("button", { name: "Seguir conectado" })).toBeFocused();

  await page.clock.fastForward(61_000);
  await expect(page).toHaveURL(/\/login/);
});

test("Seguir conectado cierra el aviso y reinicia la espera", async ({ page }) => {
  await page.clock.install({ time: new Date() });
  await iniciarSesion(page, operadora.correo, operadora.clave);

  await page.clock.fastForward(30 * MINUTO);
  const aviso = page.getByRole("alertdialog", { name: "Sesión por cerrarse" });
  await expect(aviso).toBeVisible();
  await aviso.getByRole("button", { name: "Seguir conectado" }).click();
  await expect(aviso).toBeHidden();

  await page.clock.fastForward(61_000);
  await expect(page).toHaveURL(/\/consola/);
  await expect(aviso).toBeHidden();
});

test("Esc en el aviso equivale a seguir conectado y no cierra la sesión", async ({ page }) => {
  await page.clock.install({ time: new Date() });
  await iniciarSesion(page, operadora.correo, operadora.clave);

  await page.clock.fastForward(30 * MINUTO);
  const aviso = page.getByRole("alertdialog", { name: "Sesión por cerrarse" });
  await expect(aviso).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(aviso).toBeHidden();
  await expect(page).toHaveURL(/\/consola/);
});

test("la PWA de la tripulación no muestra el aviso de inactividad", async ({ page }) => {
  await page.clock.install({ time: new Date() });
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await expect(page).toHaveURL(/\/pwa/);

  await page.clock.fastForward(31 * MINUTO);
  await expect(page.getByRole("alertdialog", { name: "Sesión por cerrarse" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/pwa/);
});

// Regresión: ClientRouter no vuelve a ejecutar el script del reloj. Si la tripulación pasa de /cuenta a la PWA
// sin recarga, el reloj no debe cerrar su sesión: la PWA avisa de los eventos pendientes antes de salir.
test("el reloj de /cuenta no cierra la sesión de la tripulación al volver a la PWA", async ({ page }) => {
  await page.clock.install({ time: new Date() });
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await page.goto("/cuenta");
  await expect(page.getByRole("heading", { name: "Mi cuenta" })).toBeVisible();

  await page.getByRole("link", { name: "Inicio" }).first().click();
  await expect(page).toHaveURL(/\/pwa/);

  // fastForward dispara una vez los timers vencidos: el aviso y el cierre se agendan en dos pasos.
  await page.clock.fastForward(30 * MINUTO);
  await page.clock.fastForward(61_000);
  // El cierre navega de forma asíncrona: se espera un tiempo acotado a que ocurra para afirmar que no ocurrió.
  const cerroSesion = await page.waitForURL(/\/login/, { timeout: 3_000 }).then(() => true, () => false);
  expect(cerroSesion).toBe(false);
  await expect(page).toHaveURL(/\/pwa/);
});
