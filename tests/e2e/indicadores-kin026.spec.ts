import pg from "pg";
import { expect, test } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion } from "./_sesion";

let db: pg.Client;
let correoJefatura = "";
let claveJefatura = "";
let correoOperadora = "";
let claveOperadora = "";

test.beforeAll(async () => {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("Falta DATABASE_URL para la prueba E2E de KIN-026.");
  db = new pg.Client({ connectionString: dbUrl });
  await db.connect();

  const j = await asegurarUsuarioSintetico(db, {
    correo: "jefatura.kpi.e2e@kintumed.local",
    rol: "jefatura",
    nombre: "Jefatura Sintética KPI",
    cargo: "Jefatura",
  });
  correoJefatura = j.correo;
  claveJefatura = j.clave;

  const op = await asegurarUsuarioSintetico(db, {
    correo: "operadora.kpi.e2e@kintumed.local",
    rol: "operadora",
    nombre: "Operadora Sintética KPI",
    cargo: "Operadora",
  });
  correoOperadora = op.correo;
  claveOperadora = op.clave;
});

test.afterAll(async () => {
  await db.end();
});

test("jefatura accede a los 12 KPI sin violaciones axe", async ({ page }) => {
  await iniciarSesion(page, correoJefatura, claveJefatura);
  await expect(page).toHaveURL(/\/consola\/indicadores/);
  await expect(page.getByRole("heading", { name: /Indicadores de gestión/i })).toBeVisible();
  const proceso = page.getByRole("table", { name: "Indicadores de proceso (KPI-P1 a KPI-P6)" });
  const servicio = page.getByRole("table", { name: "Indicadores de servicio y calidad (KPI-S1 a KPI-S6)" });
  await expect(proceso.getByText("KPI-P1", { exact: true })).toBeVisible();
  await expect(servicio.getByText("KPI-S6", { exact: true })).toBeVisible();
  await expectSinViolacionesAxe(page);
});

test.describe("reflujo 320 px (DESIGN.md)", () => {
  test.use({ viewport: { width: 320, height: 720 } });

  test("no produce scroll horizontal en 320 px", async ({ page }) => {
    await iniciarSesion(page, correoJefatura, claveJefatura);
    await expect(page).toHaveURL(/\/consola\/indicadores/);
    const listaProceso = page.getByRole("list", { name: "Indicadores de proceso (KPI-P1 a KPI-P6)" });
    await expect(listaProceso.getByText("KPI-P1", { exact: true })).toBeVisible();
    await expectSinViolacionesAxe(page);
    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(desborde).toBe(false);
  });
});

test("jefatura filtra indicadores, valida rango invertido y limpia filtros", async ({ page }) => {
  const erroresPagina: string[] = [];
  const erroresConsola: string[] = [];
  page.on("pageerror", (error) => erroresPagina.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") erroresConsola.push(msg.text());
  });

  await iniciarSesion(page, correoJefatura, claveJefatura);
  await expect(page).toHaveURL(/\/consola\/indicadores$/);

  const cursores = await page.evaluate(() => {
    const boton = document.querySelector<HTMLElement>(
      "form[aria-label='Filtros de indicadores'] button[type='submit']",
    );
    const select = document.querySelector<HTMLElement>("#filtro-claveId");
    return {
      boton: boton ? getComputedStyle(boton).cursor : null,
      select: select ? getComputedStyle(select).cursor : null,
    };
  });
  expect(cursores).toEqual({ boton: "pointer", select: "pointer" });

  await page.locator("#filtro-desde").fill("2026-01-01");
  await page.locator("#filtro-hasta").fill("2026-12-31");
  await page.locator("#filtro-claveId").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page).toHaveURL(/\/consola\/indicadores\?desde=2026-01-01&hasta=2026-12-31&claveId=\d+/);
  await expect(page.getByRole("heading", { name: /Indicadores de gestión/i })).toBeVisible();
  expect(erroresConsola).toEqual([]);

  await page.goto("/consola/indicadores?desde=2099-01-01&hasta=2099-01-31");
  await expect(page.getByText("Sin despachos por clave en el período")).toBeVisible();

  await page.locator("#filtro-desde").fill("2026-11-10");
  await page.locator("#filtro-hasta").fill("2026-10-01");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page.locator("#error-hasta")).toContainText("igual o posterior");

  // El navegador registra la respuesta 400 del rango inválido; limpiamos para validar el retorno limpio.
  erroresConsola.length = 0;
  await page.getByRole("link", { name: "Limpiar filtros" }).click();
  await expect(page).toHaveURL(/\/consola\/indicadores$/);
  expect(erroresConsola).toEqual([]);
  expect(erroresPagina).toEqual([]);
});

test("rol ajeno a jefatura es redirigido y recibe 403 en /api/indicadores", async ({ page }) => {
  await iniciarSesion(page, correoOperadora, claveOperadora);
  await page.goto("/consola/indicadores");
  await expect(page).toHaveURL(/\/consola\/solicitudes/);

  const resp = await page.request.get("/api/indicadores");
  expect(resp.status()).toBe(403);
});
