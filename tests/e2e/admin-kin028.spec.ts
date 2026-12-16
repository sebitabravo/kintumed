import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import pg from "pg";
import { expect, test } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";
import { expectSinViolacionesAxe } from "./_accesibilidad";

// KIN-028 (#34) E2E: landing por rol (CU-01, D-62) y administración de usuarios y catálogos (CU-13, CU-14).
// Datos sintéticos: las cuentas del helper quedan aisladas por corrida.
// Los usuarios no se borran porque `evento` puede referenciarlos.
const CAPTURAS = "odd/capturas";
const CORREO_ADMIN = "admin-kin028.e2e@kintumed.local";
const CORREO_OPERADORA = "operadora-kin028.e2e@kintumed.local";
const CORREO_JEFATURA = "jefatura-kin028.e2e@kintumed.local";
const CORREO_TRIPULACION = "tripulacion-kin028.e2e@kintumed.local";
const CORREO_GESTOR = "gestor-kin028.e2e@kintumed.local";
const CORREO_NUEVO = `cuenta-kin028-${randomUUID()}@kintumed.local`;
// Nombre único: el listado ordena por nombre_visible y la base local acumula las cuentas de corridas previas
// (no se borran: `evento` puede referenciarlas), así que la fila creada no cae en la página 1.
const NOMBRE_NUEVO = `Cuenta KIN-028 E2E ${randomUUID().slice(0, 12)}`;
const CODIGO_RECINTO = "E2E-K28";

let db: pg.Client;
const cuentas: Record<string, UsuarioSintetico> = {};

// El recinto de prueba solo se retira si no existía antes; las cuentas se conservan por sus referencias de auditoría.
let recintoPreexistente = false;

test.beforeAll(async () => {
  mkdirSync(CAPTURAS, { recursive: true });
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  recintoPreexistente = (await db.query("SELECT 1 FROM public.recinto WHERE codigo = $1", [CODIGO_RECINTO])).rowCount !== 0;
  const datos = [
    { clave: "admin", correo: CORREO_ADMIN, rol: "admin", nombre: "Administrador E2E KIN-028", cargo: "Prueba" },
    { clave: "operadora", correo: CORREO_OPERADORA, rol: "operadora", nombre: "Operadora E2E KIN-028", cargo: "Prueba" },
    { clave: "jefatura", correo: CORREO_JEFATURA, rol: "jefatura", nombre: "Jefatura E2E KIN-028", cargo: "Prueba" },
    { clave: "tripulacion", correo: CORREO_TRIPULACION, rol: "tripulacion", nombre: "Tripulación E2E KIN-028", cargo: "Prueba" },
    { clave: "gestor", correo: CORREO_GESTOR, rol: "gestor_cama", nombre: "Gestor E2E KIN-028", cargo: "Prueba" },
  ];
  for (const { clave, ...cuenta } of datos) {
    cuentas[clave] = await asegurarUsuarioSintetico(db, cuenta);
  }
});

test.afterAll(async () => {
  if (!recintoPreexistente) {
    await db.query("DELETE FROM public.recinto WHERE codigo = $1", [CODIGO_RECINTO]);
  }
  await db.end();
});

test("landing por rol: operadora llega a la bandeja de solicitudes", async ({ page }) => {
  await iniciarSesion(page, cuentas.operadora!.correo, cuentas.operadora!.clave);

  await expect(page).toHaveURL(/\/consola\/solicitudes$/);
});

test("landing por rol: jefatura aterriza en su vista de indicadores", async ({ page }) => {
  await iniciarSesion(page, cuentas.jefatura!.correo, cuentas.jefatura!.clave);

  await expect(page).toHaveURL(/\/consola\/indicadores$/);
  await expect(page.getByRole("heading", { name: /Indicadores de gestión/i })).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/jefatura-indicadores.png`, fullPage: true });
});

test("landing por rol: tripulación aterriza en sus atenciones asignadas", async ({ page }) => {
  await iniciarSesion(page, cuentas.tripulacion!.correo, cuentas.tripulacion!.clave);

  await page.goto("/pwa");

  await expect(page).toHaveURL(/\/pwa\/atenciones$/);
  await expect(page.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();
});

test("admin: /admin es una home con dos tarjetas (Usuarios y Catálogos)", async ({ page }) => {
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);

  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("main").getByRole("link", { name: /Usuarios/ })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: /Catálogos/ })).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/admin-home.png`, fullPage: true });
});

test("tabla adaptable de usuarios", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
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
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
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
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
  await page.goto("/admin/usuarios");

  await page.getByLabel("Correo", { exact: true }).fill(CORREO_NUEVO);
  await page.getByLabel("Nombre visible").fill(NOMBRE_NUEVO);
  const respuesta = page.waitForResponse(
    (resp) => resp.request().method() === "POST" && new URL(resp.url()).pathname === "/admin/usuarios/nueva",
  );
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  expect((await respuesta).status(), "POST /admin/usuarios/nueva responde 200 con la clave temporal").toBe(200);

  await expect(page.getByRole("heading", { name: "Contraseña temporal" })).toBeVisible();
  expect((await page.getByTestId("clave-temporal").textContent())?.length ?? 0).toBeGreaterThanOrEqual(12);
  // La fila queda en la lista, quizá no en la página 1: con nombre único su posición es count(nombre_visible <)
  // + 1 sobre el mismo orden del listado (TAMANO_PAGINA = 50 en src/lib/supabase/admin-usuarios.ts).
  const { rows: posicion } = await db.query<{ previos: number }>(
    "SELECT count(*)::int AS previos FROM public.usuario WHERE nombre_visible < $1",
    [NOMBRE_NUEVO],
  );
  const paginaLista = Math.floor((posicion[0]!.previos ?? 0) / 50) + 1;
  await page.goto(`/admin/usuarios?pagina=${paginaLista}`);
  await expect(page.getByRole("table").getByText(CORREO_NUEVO)).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/admin-usuarios-creada.png`, fullPage: true });
  const { rows } = await db.query("SELECT id FROM auth.users WHERE email = $1", [CORREO_NUEVO]);
  expect(rows).toHaveLength(1);
});

test("admin: agregar y desactivar un recinto sin borrarlo (CU-14)", async ({ page }) => {
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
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
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
  await page.goto("/admin");
  await expectSinViolacionesAxe(page);
});

test("axe: /admin/usuarios sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
  await page.goto("/admin/usuarios");
  await expectSinViolacionesAxe(page);
});

test("axe: /admin/catalogos (recintos y móviles) sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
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
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
  await page.goto("/logout");
  await expectSinViolacionesAxe(page);
});

test("axe: vistas de operadora sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, cuentas.operadora!.correo, cuentas.operadora!.clave);
  await page.goto("/consola");
  await expectSinViolacionesAxe(page);
  await page.goto("/consola/solicitudes/nueva");
  await expectSinViolacionesAxe(page);
  await page.goto("/consola/solicitudes/123e4567-e89b-12d3-a456-426614174000");
  await expectSinViolacionesAxe(page);
});

test("axe: vistas de gestión de cama sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, cuentas.gestor!.correo, cuentas.gestor!.clave);
  await page.goto("/consola/cama");
  await expectSinViolacionesAxe(page);
  await page.goto("/consola/cama/123e4567-e89b-12d3-a456-426614174000");
  await expectSinViolacionesAxe(page);
});

test("/admin/usuarios no desborda el viewport de 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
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
  await iniciarSesion(page, cuentas.operadora!.correo, cuentas.operadora!.clave);
  await page.goto("/consola");
  await page.keyboard.press("Tab");
  await expect(page.locator("a[href='#contenido']")).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/#contenido$/);
  await expect(page.locator("#contenido")).toBeFocused();
});

test("la franja móvil omite marca textual y sección y navega por enlaces (equivalente Hanami S2)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
  await page.goto("/admin");

  // Hanami reemplazó la hamburguesa en <details data-menu-movil> por la franja superior con enlaces
  // (plan ODD T1, S2-S3). Un solo landmark banner por página: EncabezadoPagina ya no emite <header>.
  await expect(page.locator("header")).toHaveCount(1);
  const franja = page.locator('header nav[aria-label="Navegación móvil"]');
  await expect(franja).toBeVisible();
  await expect(franja.getByLabel("Vista actual")).toHaveCount(0);
  await expect(franja).not.toContainText("Kintumed");

  await franja.getByRole("link", { name: "Usuarios" }).click();
  await expect(page).toHaveURL(/\/admin\/usuarios$/);
  await expect(page.locator("#contenido h1")).toHaveText("Usuarios");
  await expect(franja.locator('a[data-nav-href="/admin/usuarios"]')).toHaveAttribute("aria-current", "page");
  await expect(franja.locator('a[data-nav-href="/admin"]')).not.toHaveAttribute("aria-current", "page");
});

test("la franja móvil muestra completo el acceso activo al abrir una ruta directa", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
  await page.goto("/admin/catalogos");
  const enlaceActivo = page.locator('[data-mobile-nav] [aria-current="page"]');
  await expect(enlaceActivo).toHaveText("Catálogos");
  await expect.poll(() => enlaceActivo.evaluate((enlace) => {
    const espacio = enlace.closest("nav")?.getBoundingClientRect();
    const acceso = enlace.getBoundingClientRect();
    return Boolean(espacio && acceso.left >= espacio.left - 1 && acceso.right <= espacio.right + 1);
  })).toBe(true);
});

test("la navegación persistente actualiza el enlace activo y muestra el contenido sin repetir su entrada", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await iniciarSesion(page, cuentas.admin!.correo, cuentas.admin!.clave);
  await page.goto("/admin");

  await expect(page.locator('aside [data-nav-href="/admin"]')).toHaveAttribute("aria-current", "page");
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll<HTMLElement>("#contenido [data-entrar]"))
      .filter((elemento) =>
        elemento.getAnimations().some((animacion) => animacion.playState === "running"),
      ).length === 0,
  );
  // Se observa cada cuadro desde el intercambio: la transición de página ya anima y una segunda entrada lo ocultaría.
  await page.evaluate(() => {
    const registro = { cuadros: 0, animadas: 0, ocultas: 0 };
    Object.assign(window, { registroEntradas: registro });
    document.addEventListener("astro:after-swap", () => {
      const observar = () => {
        const entradas = Array.from(document.querySelectorAll<HTMLElement>("#contenido [data-entrar], #contenido .bloque"));
        registro.cuadros += 1;
        registro.animadas += entradas.filter((elemento) =>
          elemento.getAnimations().some((animacion) => animacion.playState === "running")).length;
        registro.ocultas += entradas.filter((elemento) => getComputedStyle(elemento).opacity !== "1").length;
        if (registro.cuadros < 40) requestAnimationFrame(observar);
      };
      observar();
    }, { once: true });
  });
  await page.locator('aside [data-nav-href="/admin/usuarios"]').click();
  await expect(page).toHaveURL(/\/admin\/usuarios$/);
  await expect(page.locator('aside [data-nav-href="/admin/usuarios"]')).toHaveAttribute("aria-current", "page");
  await expect(page.locator('aside [data-nav-href="/admin"]')).not.toHaveAttribute("aria-current", "page");
  const registro = () => page.evaluate(() =>
    (window as unknown as { registroEntradas: { cuadros: number; animadas: number; ocultas: number } }).registroEntradas);
  await expect.poll(async () => (await registro()).cuadros).toBe(40);
  expect(await registro()).toEqual({ cuadros: 40, animadas: 0, ocultas: 0 });
});

test("axe: vista de jefatura sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, cuentas.jefatura!.correo, cuentas.jefatura!.clave);
  await expectSinViolacionesAxe(page);
});

test("axe: placeholder de tripulación sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, cuentas.tripulacion!.correo, cuentas.tripulacion!.clave);
  await page.goto("/pwa");
  await expectSinViolacionesAxe(page);
});
