// Primeros pasos por rol (vista inicial de cada rol). Datos sintéticos; no requiere solicitudes.
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { USER_ROLES, type UserRole } from "../../src/db/enums";
import { rutaVistaInicial } from "../../src/lib/vistas/landing";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

// El panel aparece en la vista inicial de cada rol: la misma ruta que calcula el componente.
const ROLES = USER_ROLES;
const cuentas: Partial<Record<UserRole, UsuarioSintetico>> = {};
let db: pg.Client;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();

  for (const rol of ROLES) {
    cuentas[rol] = await asegurarUsuarioSintetico(db, {
      correo: `${rol}.primeros-pasos.e2e@kintumed.local`,
      rol,
      nombre: `Cuenta sintética ${rol}`,
      cargo: "Cuenta de prueba",
    });
  }
});

test.afterAll(async () => {
  await db.end();
});

const cuentaDe = (rol: UserRole): UsuarioSintetico => {
  const cuenta = cuentas[rol];
  if (!cuenta) throw new Error(`Falta la cuenta sintética de ${rol}`);
  return cuenta;
};

const panel = (page: Page) => page.locator("[data-primeros-pasos]");
const botonOcultar = (page: Page) => page.getByRole("button", { name: "Ocultar primeros pasos" });
const botonReabrir = (page: Page) => page.getByRole("button", { name: "Ver primeros pasos" });

const abrirVistaInicial = async (page: Page, rol: UserRole): Promise<void> => {
  const cuenta = cuentaDe(rol);
  await iniciarSesion(page, cuenta.correo, cuenta.clave);
  await page.goto(rutaVistaInicial(rol));
};

for (const rol of ROLES) {
  test(`${rol}: el panel aparece en su vista inicial, enlaza al manual y cumple axe`, async ({ page }) => {
    await abrirVistaInicial(page, rol);

    await expect(page.getByRole("heading", { name: "Primeros pasos" })).toBeVisible();
    const enlaces = panel(page).getByRole("link", { name: /Ver en el manual:/ });
    const hrefs = await enlaces.evaluateAll((nodos) => nodos.map((nodo) => nodo.getAttribute("href") ?? ""));

    expect(hrefs.length).toBeGreaterThanOrEqual(3);
    expect(hrefs.length).toBeLessThanOrEqual(5);
    for (const href of hrefs) expect(href).toMatch(/^\/manual#[a-z-]+$/);
    await expectSinViolacionesAxe(page);
  });
}

test("descartar el panel persiste al recargar y no escribe datos en el servidor", async ({ page }) => {
  // admin no tiene islas de Preact: sus peticiones son solo las de la página, sin refrescos en segundo plano.
  await abrirVistaInicial(page, "admin");
  await expect(panel(page)).toBeVisible();
  const escrituras: string[] = [];
  const registrarEscritura = (solicitud: { method(): string; url(): string }) => {
    if (!["GET", "HEAD"].includes(solicitud.method())) escrituras.push(`${solicitud.method()} ${solicitud.url()}`);
  };
  page.on("request", registrarEscritura);

  await botonOcultar(page).click();
  await expect(panel(page)).toBeHidden();
  await expect(botonReabrir(page)).toBeVisible();
  page.off("request", registrarEscritura);
  await page.reload();

  await expect(panel(page)).toBeHidden();
  await expect(botonReabrir(page)).toBeVisible();
  expect(escrituras).toEqual([]);
});

test("reabrir muestra el panel, mueve el foco a su título y borra el descarte", async ({ page }) => {
  await abrirVistaInicial(page, "jefatura");

  await botonOcultar(page).click();
  await botonReabrir(page).click();

  await expect(panel(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Primeros pasos" })).toBeFocused();
  await page.reload();
  await expect(panel(page)).toBeVisible();
});

test("tras una navegación interna el panel descartado sigue oculto", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await abrirVistaInicial(page, "operadora");
  await botonOcultar(page).click();

  const menu = page.getByRole("navigation", { name: "Navegación de escritorio" });
  await menu.getByRole("link", { name: "Nueva solicitud", exact: true }).click();
  await expect(page).toHaveURL(/\/consola\/solicitudes\/nueva/);
  await menu.getByRole("link", { name: "Bandeja", exact: true }).click();

  await expect(page).toHaveURL(/\/consola\/solicitudes(\?|$)/);
  await expect(panel(page)).toBeHidden();
  await expect(botonReabrir(page)).toBeVisible();
});

test("en 320 px el panel de tripulación no provoca scroll horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await abrirVistaInicial(page, "tripulacion");

  await expect(panel(page)).toBeVisible();
  const desbordamiento = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(desbordamiento).toBeLessThanOrEqual(0);
});

test("en el teléfono un solo toque muestra los pasos, al abrir y al reabrir", async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 770 });
  await abrirVistaInicial(page, "tripulacion");
  const primerPaso = panel(page).getByText("Revisar las atenciones asignadas", { exact: true });

  await expect(botonOcultar(page)).toBeHidden();
  await panel(page).getByText("Ver los 5 pasos", { exact: true }).click();
  await expect(primerPaso).toBeVisible();

  await botonOcultar(page).click();
  await page.reload();
  await botonReabrir(page).click();
  await expect(primerPaso).toBeVisible();
});
