import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

// axe-core 4.14.0 (dependencia de desarrollo, KIN-028): se inyecta en la página y se ejecuta sobre el DOM.
const requerir = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(requerir.resolve("axe-core/axe.min.js"), "utf8");
const ETIQUETAS_WCAG = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

// KIN-028 (#34) E2E: landing por rol (CU-01, D-62) y administración de usuarios y catálogos (CU-13, CU-14).
// Datos sintéticos: todas las cuentas y elementos de catálogo llevan el sufijo `e2e` y se borran al final.
const CAPTURAS = "odd/capturas";
const CORREO_ADMIN = "admin-kin028.e2e@kintumed.local";
const CORREO_OPERADORA = "operadora-kin028.e2e@kintumed.local";
const CORREO_JEFATURA = "jefatura-kin028.e2e@kintumed.local";
const CORREO_TRIPULACION = "tripulacion-kin028.e2e@kintumed.local";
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

test("landing por rol: operadora llega a la captura de solicitud", async ({ page }) => {
  await iniciarSesion(page, CORREO_OPERADORA, cuentas.operadora!.clave);

  await expect(page).toHaveURL(/\/consola\/solicitudes\/nueva$/);
});

test("landing por rol: jefatura ve el placeholder con su issue, no un 404", async ({ page }) => {
  await iniciarSesion(page, CORREO_JEFATURA, cuentas.jefatura!.clave);

  await expect(page.getByRole("heading", { name: "Esta vista aún no está disponible" })).toBeVisible();
  await expect(page.getByText("KIN-011 · #17 bandeja")).toBeVisible();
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
  await expect(page.getByText(CORREO_NUEVO)).toBeVisible();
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

// Accesibilidad (DESIGN.md: contraste AA, objetivos de 44 px, foco visible). Falla si axe encuentra cualquier violación.
const expectSinViolacionesAxe = async (page: Page) => {
  // axe audita el estado final: se cierran las animaciones finitas de entrada antes de medir contraste.
  await page.evaluate(() => {
    document.getAnimations().forEach((animacion) => {
      try {
        animacion.finish();
      } catch {
        // Las animaciones infinitas (pulso de estado pendiente) no se pueden finalizar.
      }
    });
  });
  await page.addScriptTag({ content: AXE_SOURCE });
  const hallazgos = await page.evaluate(async (etiquetas: string[]) => {
    const axe = (window as unknown as {
      axe: {
        run: (
          contexto: Document,
          opciones: unknown,
        ) => Promise<{ violations: { id: string; impact?: string | null; nodes: { target: string[] }[] }[] }>;
      };
    }).axe;
    const resultado = await axe.run(document, { runOnly: { type: "tag", values: etiquetas } });
    return resultado.violations.map((violacion) => ({
      id: violacion.id,
      impacto: violacion.impact,
      nodos: violacion.nodes.map((nodo) => nodo.target.join(" ")),
    }));
  }, ETIQUETAS_WCAG);
  expect(hallazgos, "violaciones axe").toEqual([]);
};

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

test("axe: placeholder de jefatura sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_JEFATURA, cuentas.jefatura!.clave);
  await expectSinViolacionesAxe(page);
});

test("axe: placeholder de tripulación sin violaciones WCAG 2.2 AA", async ({ page }) => {
  await iniciarSesion(page, CORREO_TRIPULACION, cuentas.tripulacion!.clave);
  await page.goto("/pwa");
  await expectSinViolacionesAxe(page);
});
