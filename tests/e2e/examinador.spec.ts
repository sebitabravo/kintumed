// Pruebas adversariales en el navegador (docs/seguridad.md): lo que intentaría un examinador sin herramientas
// especiales. Solo cubre huecos que matriz-roles, acceso-admin, pwa-sin-conexion y zoom no prueban.
import { randomInt } from "node:crypto";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const CARGA_XSS = '"><img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';

let db: pg.Client;
let operadora: UsuarioSintetico;
let admin: UsuarioSintetico;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  operadora = await asegurarUsuarioSintetico(db, {
    correo: "operadora.examinador.e2e@kintumed.local",
    rol: "operadora",
    nombre: "Operadora sintética examinador",
    cargo: "Operadora",
  });
  admin = await asegurarUsuarioSintetico(db, {
    correo: "admin.examinador.e2e@kintumed.local",
    rol: "admin",
    nombre: "Admin sintético examinador",
    cargo: "Administración",
  });
});

test.afterAll(async () => {
  await db?.end();
});

const sinEjecucion = async (page: Page): Promise<void> => {
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
};

async function llenarAlta(page: Page, codigo: string): Promise<void> {
  await page.goto("/consola/solicitudes/nueva");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByLabel(/Código sintético del paciente/).fill(codigo);
  await page.getByLabel("Clave de traslado").selectOption({ index: 1 });
  await page.getByLabel("Vía de ingreso").selectOption({ index: 1 });
  await page.getByLabel("Servicio de origen").selectOption({ index: 1 });
  await page.getByLabel("Recinto de destino").selectOption({ index: 1 });
  await page.getByLabel("Tipo de móvil requerido").selectOption({ index: 1 });
}

const solicitudesDe = async (codigo: string): Promise<number> =>
  (await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM public.solicitud_traslado s
     JOIN public.paciente p ON p.id = s.paciente_id WHERE p.codigo_sintetico = $1`,
    [codigo],
  )).rows[0]!.n;

test("volver atrás después de cerrar sesión no muestra la bandeja", async ({ page }) => {
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await page.goto("/consola/solicitudes");
  await expect(page).toHaveURL(/\/consola\/solicitudes/);
  await page.goto("/logout");
  await page.getByTestId("logout-confirmar").click();
  await page.waitForURL((url) => !url.pathname.startsWith("/logout"));
  await page.goBack();
  await expect(page).toHaveURL(/\/login/);
});

test("doble clic en Registrar solicitud crea una sola solicitud", async ({ page }) => {
  const codigo = `PAC-${randomInt(700_000, 799_999)}`;
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await llenarAlta(page, codigo);
  await page.getByRole("button", { name: "Registrar solicitud" }).dblclick();
  await expect(page.getByRole("status")).toContainText("Solicitud registrada. Folio N.º");
  expect(await solicitudesDe(codigo)).toBe(1);
});

test("con la sesión cerrada a mitad del formulario no se registra nada y se pide iniciar sesión", async ({
  page,
  context,
}) => {
  const codigo = `PAC-${randomInt(800_000, 899_999)}`;
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await llenarAlta(page, codigo);
  await context.clearCookies();
  await page.getByRole("button", { name: "Registrar solicitud" }).click();
  await expect(page.getByRole("status").or(page.getByRole("alert")).or(page.locator("#email")).first())
    .toBeVisible();
  await expect(page.getByText("Solicitud registrada. Folio N.º")).toHaveCount(0);
  expect(await solicitudesDe(codigo)).toBe(0);
});

test("HTML en parámetros de URL no se ejecuta ni se inyecta", async ({ page }) => {
  page.on("dialog", (dialogo) => {
    throw new Error(`Diálogo inesperado: ${dialogo.message()}`);
  });
  const carga = encodeURIComponent(CARGA_XSS);
  await page.goto(`/login?error=${carga}`);
  await sinEjecucion(page);

  await iniciarSesion(page, operadora.correo, operadora.clave);
  await page.goto(`/consola/solicitudes?folio=${carga}&desde=${carga}&estado=${carga}`);
  await sinEjecucion(page);
});

test("variantes codificadas de una ruta de admin no la abren a otro rol", async ({ page }) => {
  await iniciarSesion(page, operadora.correo, operadora.clave);
  for (const ruta of ["/adm%69n/usuarios", "/admin//usuarios", "/admin/usuarios/", "/ADMIN/usuarios", "/admin/./usuarios"]) {
    await page.goto(ruta);
    await expect(page.locator('form[action="/admin/usuarios/nueva"]'), ruta).toHaveCount(0);
  }
  // Control: el mismo marcador sí aparece para el rol que tiene acceso.
  await page.context().clearCookies();
  await iniciarSesion(page, admin.correo, admin.clave);
  await page.goto("/adm%69n/usuarios");
  await expect(page.locator('form[action="/admin/usuarios/nueva"]')).toHaveCount(1);
});

test("?aviso= con nombres de Object.prototype no muestra un aviso vacío", async ({ page }) => {
  await iniciarSesion(page, admin.correo, admin.clave);
  for (const ruta of ["/admin/usuarios", "/admin/catalogos"]) {
    for (const aviso of ["constructor", "__proto__", "toString"]) {
      const respuesta = await page.goto(`${ruta}?aviso=${aviso}`);
      expect(respuesta?.status()).toBe(200);
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(page.getByRole("status")).toHaveCount(0);
    }
  }
});
