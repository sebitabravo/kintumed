import { mkdirSync } from "node:fs";
import pg from "pg";
import { expect, test } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";
import { expectSinViolacionesAxe } from "./_accesibilidad";

// KIN-028 (#34) E2E: landing por rol (CU-01, D-62) y administración de usuarios y catálogos (CU-13, CU-14).
// Datos sintéticos: todas las cuentas y elementos de catálogo llevan el sufijo `e2e` y se borran al final.
const CAPTURAS = "odd/capturas";
const CORREO_ADMIN = "admin-kin028.e2e@kintumed.local";
const CORREO_OPERADORA = "operadora-kin028.e2e@kintumed.local";
const CORREO_JEFATURA = "jefatura-kin028.e2e@kintumed.local";
const CORREO_TRIPULACION = "tripulacion-kin028.e2e@kintumed.local";
const CORREO_GESTOR = "gestor-kin028.e2e@kintumed.local";
const CORREO_NUEVO = "cuenta-kin028-e2e@kintumed.local";
const CODIGO_RECINTO = "E2E-K28";

let db: pg.Client;
const cuentas: Record<string, UsuarioSintetico> = {};

// Propiedad: el spec borra solo lo que creó en esta corrida. Si una cuenta o un recinto de prueba ya existe, se conserva.
const creadasEnCorrida = new Set<string>();
let nuevoPreexistente = false;
let recintoPreexistente = false;

const existeAuth = async (correo: string): Promise<boolean> =>
  (await db.query("SELECT 1 FROM auth.users WHERE email = $1", [correo])).rowCount !== 0;

const borrarCuentaAuth = async (id: string) =>
  fetch(`${process.env.PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`,
    },
  });

test.beforeAll(async () => {
  mkdirSync(CAPTURAS, { recursive: true });
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  nuevoPreexistente = await existeAuth(CORREO_NUEVO);
  recintoPreexistente = (await db.query("SELECT 1 FROM public.recinto WHERE codigo = $1", [CODIGO_RECINTO])).rowCount !== 0;
  const datos = [
    { clave: "admin", correo: CORREO_ADMIN, rol: "admin", nombre: "Administrador E2E KIN-028", cargo: "Prueba" },
    { clave: "operadora", correo: CORREO_OPERADORA, rol: "operadora", nombre: "Operadora E2E KIN-028", cargo: "Prueba" },
    { clave: "jefatura", correo: CORREO_JEFATURA, rol: "jefatura", nombre: "Jefatura E2E KIN-028", cargo: "Prueba" },
    { clave: "tripulacion", correo: CORREO_TRIPULACION, rol: "tripulacion", nombre: "Tripulación E2E KIN-028", cargo: "Prueba" },
    { clave: "gestor", correo: CORREO_GESTOR, rol: "gestor_cama", nombre: "Gestor E2E KIN-028", cargo: "Prueba" },
  ];
  for (const { clave, ...cuenta } of datos) {
    const existia = await existeAuth(cuenta.correo);
    cuentas[clave] = await asegurarUsuarioSintetico(db, cuenta);
    if (!existia) creadasEnCorrida.add(cuentas[clave]!.id);
  }
});

test.afterAll(async () => {
  if (!nuevoPreexistente) {
    const { rows } = await db.query<{ id: string }>("SELECT id FROM auth.users WHERE email = $1", [CORREO_NUEVO]);
    for (const { id } of rows) {
      await db.query("DELETE FROM public.usuario WHERE id = $1", [id]);
      await borrarCuentaAuth(id);
    }
  }
  if (!recintoPreexistente) {
    await db.query("DELETE FROM public.recinto WHERE codigo = $1", [CODIGO_RECINTO]);
  }
  for (const id of creadasEnCorrida) {
    await db.query("DELETE FROM public.auditoria_acceso WHERE usuario_id = $1", [id]);
    await db.query("DELETE FROM public.usuario WHERE id = $1", [id]);
    await borrarCuentaAuth(id);
  }
  await db.end();
});

test("landing por rol: operadora llega a la bandeja de solicitudes", async ({ page }) => {
  await iniciarSesion(page, CORREO_OPERADORA, cuentas.operadora!.clave);

  await expect(page).toHaveURL(/\/consola\/solicitudes$/);
});

test("landing por rol: jefatura ve el placeholder con sus issues, no un 404", async ({ page }) => {
  await iniciarSesion(page, CORREO_JEFATURA, cuentas.jefatura!.clave);

  await expect(page.getByRole("heading", { name: "Esta vista aún no está disponible" })).toBeVisible();
  await expect(page.getByText("KIN-012 · #18 historial")).toBeVisible();
  await expect(page.getByText("KIN-011 · #17 bandeja")).toHaveCount(0);
  await page.screenshot({ path: `${CAPTURAS}/jefatura-placeholder.png`, fullPage: true });
});

test("landing por rol: tripulación ve el placeholder de PWA", async ({ page }) => {
  await iniciarSesion(page, CORREO_TRIPULACION, cuentas.tripulacion!.clave);

  await page.goto("/pwa");

  await expect(page.getByText("KIN-016 · #22 PWA instalable")).toBeVisible();
});

test("admin: /admin es una home con dos tarjetas (Usuarios y Catálogos)", async ({ page }) => {
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);

  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("main").getByRole("link", { name: /Usuarios/ })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: /Catálogos/ })).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/admin-home.png`, fullPage: true });
});

test("tabla adaptable de usuarios", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin/usuarios");

  const tabla = page.getByRole("table", { name: "Cuentas de usuarios" });
  await expect(tabla).toBeVisible();
  const filas = tabla.locator("tbody tr");
  await expect(filas.first()).toBeVisible();
  await expect(filas.first().locator("td")).toHaveCount(4);
  await expect(filas.first().locator("td").nth(1)).not.toBeEmpty();
  await expect(filas.first().locator("td").nth(2)).not.toBeEmpty();
  await expect(filas.first().locator("summary")).toHaveAccessibleName(/Gestionar cuenta de .+/);
  const cuentasEscritorio = await filas.evaluateAll((filasTabla) =>
    filasTabla.map((fila) => fila.querySelector("td")?.textContent?.replace(/\s+/g, " ").trim() ?? ""),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(tabla).not.toBeVisible();
  const lista = page.getByRole("list", { name: "Cuentas de usuarios" });
  await expect(lista).toBeVisible();
  const filasMovil = lista.locator(":scope > li");
  await expect(filasMovil).toHaveCount(cuentasEscritorio.length);
  const cuentasMovil = await filasMovil.evaluateAll((filasLista) =>
    filasLista.map((fila) => fila.querySelector("dl > div dd")?.textContent?.replace(/\s+/g, " ").trim() ?? ""),
  );
  expect(cuentasMovil).toEqual(cuentasEscritorio);
  await expect(filasMovil.first().getByText("Cuenta", { exact: true })).toBeVisible();
  await expect(filasMovil.first().getByText("Rol", { exact: true })).toBeVisible();
  await expect(filasMovil.first().getByText("Estado", { exact: true })).toBeVisible();
  await expect(filasMovil.first().locator("summary")).toHaveAccessibleName(/Gestionar cuenta de .+/);
});

test("admin: el contador conserva el valor completo desde el primer render sin animar cifras", async ({ page }) => {
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin/usuarios");

  const contador = page.locator("[data-contador]");
  const valorCompleto = await page.locator("[data-contador] .sr-only").textContent();
  await expect(page.locator("[data-contador-visible]")).toHaveText(valorCompleto ?? "");
  const valoresDuranteEntrada: string[] = [];
  for (let muestra = 0; muestra < 20; muestra += 1) {
    valoresDuranteEntrada.push((await page.locator("[data-contador-visible]").textContent()) ?? "");
    await page.waitForTimeout(30);
  }
  expect(new Set(valoresDuranteEntrada)).toEqual(new Set([valorCompleto ?? ""]));
  await expect.poll(() => contador.evaluate((elemento) => elemento.getAnimations().length)).toBe(0);
});

test("admin: crear cuenta desde /admin/usuarios responde 303 y queda en la lista (antes 403)", async ({ page }) => {
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin/usuarios");

  await page.getByLabel("Correo", { exact: true }).fill(CORREO_NUEVO);
  await page.getByLabel("Contraseña inicial (mínimo 12 caracteres)").fill("clave-inicial-e2e-123");
  await page.getByLabel("Nombre visible").fill("Cuenta KIN-028 E2E");
  const respuesta = page.waitForResponse(
    (resp) => resp.request().method() === "POST" && new URL(resp.url()).pathname === "/api/admin/usuarios",
  );
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  expect((await respuesta).status(), "POST /api/admin/usuarios responde 303 (Post/Redirect/Get)").toBe(303);

  await expect(page.getByRole("status")).toContainText("Cuenta creada");
  await expect(page.getByRole("table").getByText(CORREO_NUEVO)).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/admin-usuarios-creada.png`, fullPage: true });
  const { rows } = await db.query("SELECT id FROM auth.users WHERE email = $1", [CORREO_NUEVO]);
  expect(rows).toHaveLength(1);
});

test("admin: agregar y desactivar un recinto sin borrarlo (CU-14)", async ({ page }) => {
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin/catalogos?catalogo=recinto");

  await page.getByLabel("Sigla", { exact: true }).fill(CODIGO_RECINTO);
  await page.getByLabel("Nombre", { exact: true }).fill("Recinto de prueba KIN-028");
  await page.getByLabel("Tipo", { exact: true }).selectOption("otro");
  await page.getByRole("button", { name: "Agregar elemento" }).click();
  await expect(page.getByRole("status")).toContainText("Elemento agregado");

  const tarjeta = page.getByRole("listitem").filter({ hasText: "Recinto de prueba KIN-028" });
  await tarjeta.getByRole("button", { name: /Desactivar/ }).click();
  await expect(page.getByRole("status")).toContainText("Situación del elemento guardada");
  await expect(page.getByRole("listitem").filter({ hasText: "Recinto de prueba KIN-028" }).getByText("Desactivado")).toBeVisible();

  const { rows } = await db.query<{ vigente: boolean }>("SELECT vigente FROM public.recinto WHERE codigo = $1", [CODIGO_RECINTO]);
  expect(rows).toEqual([{ vigente: false }]);
  await page.screenshot({ path: `${CAPTURAS}/admin-catalogos-recinto.png`, fullPage: true });
});

test("axe: /admin sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin");
  await expectSinViolacionesAxe(page);
});

test("axe: /admin/usuarios sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin/usuarios");
  await expectSinViolacionesAxe(page);
});

test("axe: /admin/catalogos (recintos y móviles) sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin/catalogos?catalogo=recinto");
  await expectSinViolacionesAxe(page);
  await page.goto("/admin/catalogos?catalogo=movil");
  await expectSinViolacionesAxe(page);
});

test("axe: /login sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await page.goto("/login");
  await expectSinViolacionesAxe(page);
});

test("axe: /logout autenticado sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/logout");
  await expectSinViolacionesAxe(page);
});

test("axe: vistas de operadora sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_OPERADORA, cuentas.operadora!.clave);
  await page.goto("/consola");
  await expectSinViolacionesAxe(page);
  await page.goto("/consola/solicitudes/nueva");
  await expectSinViolacionesAxe(page);
  await page.goto("/consola/solicitudes/123e4567-e89b-12d3-a456-426614174000");
  await expectSinViolacionesAxe(page);
});

test("axe: vistas de gestión de cama sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_GESTOR, cuentas.gestor!.clave);
  await page.goto("/consola/cama");
  await expectSinViolacionesAxe(page);
  await page.goto("/consola/cama/123e4567-e89b-12d3-a456-426614174000");
  await expectSinViolacionesAxe(page);
});

test("/admin/usuarios no desborda el viewport de 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin/usuarios");

  const medicion = await page.evaluate(() => ({
    anchoDocumento: document.documentElement.scrollWidth,
    estructura: Array.from(document.querySelectorAll<HTMLElement>("main, main > div, main section, main form, main input, main select"))
      .slice(0, 16)
      .map((elemento) => ({
        etiqueta: elemento.tagName.toLowerCase(),
        clase: String(elemento.className).slice(0, 100),
        ancho: Math.round(elemento.getBoundingClientRect().width),
        cliente: elemento.clientWidth,
        desplazable: elemento.scrollWidth,
      })),
    desbordes: Array.from(document.querySelectorAll<HTMLElement>("body *"))
      .map((elemento) => ({ elemento, rectangulo: elemento.getBoundingClientRect() }))
      .filter(({ rectangulo }) => rectangulo.right > window.innerWidth + 1)
      .slice(0, 16)
      .map(({ elemento, rectangulo }) => ({
        etiqueta: elemento.tagName.toLowerCase(),
        clase: String(elemento.className).slice(0, 100),
        derecha: Math.round(rectangulo.right),
        ancho: Math.round(rectangulo.width),
      })),
  }));
  expect(medicion.anchoDocumento, JSON.stringify({ estructura: medicion.estructura, desbordes: medicion.desbordes }))
    .toBeLessThanOrEqual(320);
});

test("el skip-link es el primer foco de consola y enfoca el contenido", async ({ page }) => {
  await iniciarSesion(page, CORREO_OPERADORA, cuentas.operadora!.clave);
  await page.goto("/consola");
  await page.keyboard.press("Tab");
  await expect(page.locator("a[href='#contenido']")).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/#contenido$/);
  await expect(page.locator("#contenido")).toBeFocused();
});

test("el título móvil de la vista cambia con navegación cliente persistente", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin");
  const titulo = page.getByLabel("Vista actual");
  await expect(titulo).toHaveText("Administración");

  await page.locator("summary").filter({ hasText: "Menú" }).click();
  await page.getByRole("navigation", { name: "Navegación móvil" }).getByRole("link", { name: "Usuarios" }).click();
  await expect(page).toHaveURL(/\/admin\/usuarios$/);
  await expect(titulo).toHaveText("Usuarios");
});

test("la navegación persistente desliza el indicador y anima una sola entrada de contenido", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await iniciarSesion(page, CORREO_ADMIN, cuentas.admin!.clave);
  await page.goto("/admin");

  const indicador = page.locator("[data-indicador-nav]");
  const transformInicial = await indicador.evaluate((elemento) => getComputedStyle(elemento).transform);
  await page.locator('aside [data-nav-href="/admin/usuarios"]').click();
  await expect(page).toHaveURL(/\/admin\/usuarios$/);
  await expect(page.locator('aside [data-nav-href="/admin/usuarios"]')).toHaveAttribute("aria-current", "page");
  await expect.poll(() => indicador.evaluate((elemento) => getComputedStyle(elemento).transform))
    .not.toBe(transformInicial);

  // Cuenta elementos con alguna animación en curso: opacidad y transform de una misma entrada son dos animaciones.
  const entradas = page.locator("#contenido [data-entrar]");
  const elementosConAnimacion = () => entradas.evaluateAll((elementos) =>
    elementos.filter((elemento) => elemento.getAnimations()
      .some((animacion) => animacion.playState === "running" || animacion.playState === "finished")).length,
  );
  const elementosAnimados = () => entradas.evaluateAll((elementos) =>
    elementos.filter((elemento) => elemento.getAnimations()
      .some((animacion) => animacion.playState === "running")).length,
  );
  await expect.poll(elementosConAnimacion).toBe(1);
  await expect.poll(elementosAnimados).toBe(0);
});

test("axe: placeholder de jefatura sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_JEFATURA, cuentas.jefatura!.clave);
  await expectSinViolacionesAxe(page);
});

test("axe: placeholder de tripulación sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_TRIPULACION, cuentas.tripulacion!.clave);
  await page.goto("/pwa");
  await expectSinViolacionesAxe(page);
});
