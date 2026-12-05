import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, test } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

// Cambio y restablecimiento de contraseña sin correo (el SMTP por defecto solo llega a miembros del equipo).
// Datos sintéticos: cada corrida crea cuentas con correo único; no se borran porque evento.actor_id las referencia.
const CLAVE_NUEVA = "clave-nueva-e2e-2026";
const CLAVE_EQUIVOCADA = "clave-equivocada-e2e-000";

let db: pg.Client;
let admin: UsuarioSintetico;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  admin = await asegurarUsuarioSintetico(db, {
    correo: "admin-clave.e2e@kintumed.local",
    rol: "admin",
    nombre: "Administrador E2E clave",
    cargo: "Prueba",
  });
});

test.afterAll(async () => {
  await db.end();
});

const nombreUnico = (prefijo: string): string => `${prefijo} ${randomUUID().slice(0, 12)}`;

// Crea la cuenta desde la UI y devuelve la clave temporal que muestra la respuesta del POST.
async function crearCuentaConClaveTemporal(page: import("@playwright/test").Page, correo: string, nombre: string) {
  await iniciarSesion(page, admin.correo, admin.clave);
  await page.goto("/admin/usuarios");
  await page.getByLabel("Correo", { exact: true }).fill(correo);
  await page.getByLabel("Nombre visible").fill(nombre);
  const respuesta = page.waitForResponse(
    (resp) => resp.request().method() === "POST" && new URL(resp.url()).pathname === "/admin/usuarios/nueva",
  );
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  expect((await respuesta).status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Contraseña temporal" })).toBeVisible();
  return (await page.getByTestId("clave-temporal").textContent())?.trim() ?? "";
}

test("alta con clave temporal: se muestra una vez y el primer ingreso exige cambiarla", async ({ page }) => {
  const correo = `alta-clave-${randomUUID()}@kintumed.local`;
  const claveTemporal = await crearCuentaConClaveTemporal(page, correo, nombreUnico("Alta clave E2E"));

  await page.goto("/admin/usuarios");
  await expect(page.getByTestId("clave-temporal")).toHaveCount(0);

  await page.context().clearCookies();
  await iniciarSesion(page, correo, claveTemporal);
  await expect(page).toHaveURL(/\/cuenta\/clave/);
  await expect(page.getByText("Su contraseña es temporal")).toBeVisible();

  await page.goto("/consola");
  await expect(page).toHaveURL(/\/cuenta\/clave/);
});

test("cambio con contraseña actual incorrecta falla y no cambia la clave", async ({ page }) => {
  const correo = `clave-equivocada-${randomUUID()}@kintumed.local`;
  const claveTemporal = await crearCuentaConClaveTemporal(page, correo, nombreUnico("Clave equivocada E2E"));
  await page.context().clearCookies();
  await iniciarSesion(page, correo, claveTemporal);

  await page.getByLabel("Contraseña actual").fill(CLAVE_EQUIVOCADA);
  await page.getByLabel(/Contraseña nueva/).fill(CLAVE_NUEVA);
  await page.getByLabel("Repita la contraseña nueva").fill(CLAVE_NUEVA);
  await page.getByRole("button", { name: "Guardar nueva contraseña" }).click();

  await expect(page.getByText("La contraseña actual no coincide")).toBeVisible();
  await expect(page).toHaveURL(/\/cuenta\/clave/);
});

test("cambio correcto: la nueva clave entra y la temporal deja de servir", async ({ page }) => {
  const correo = `clave-nueva-${randomUUID()}@kintumed.local`;
  const claveTemporal = await crearCuentaConClaveTemporal(page, correo, nombreUnico("Clave nueva E2E"));
  await page.context().clearCookies();
  await iniciarSesion(page, correo, claveTemporal);

  await page.getByLabel("Contraseña actual").fill(claveTemporal);
  await page.getByLabel(/Contraseña nueva/).fill(CLAVE_NUEVA);
  await page.getByLabel("Repita la contraseña nueva").fill(CLAVE_NUEVA);
  await page.getByRole("button", { name: "Guardar nueva contraseña" }).click();
  // Cambiar la clave cierra la sesión (D-131): se vuelve a /login y se entra con la clave nueva.
  await page.waitForURL((url) => url.pathname === "/login");

  await page.context().clearCookies();
  await iniciarSesion(page, correo, CLAVE_NUEVA);
  await expect(page).not.toHaveURL(/\/cuenta\/clave/);

  await page.context().clearCookies();
  await expect(iniciarSesion(page, correo, claveTemporal)).rejects.toThrow();
});

test("restablecer contraseña revoca la sesión abierta y exige cambiar la clave", async ({ page, browser }) => {
  const nombreOperadora = nombreUnico("Operadora restablecer E2E");
  const operadora = await asegurarUsuarioSintetico(db, {
    correo: "operadora-restablecer.e2e@kintumed.local",
    rol: "operadora",
    nombre: nombreOperadora,
    cargo: "Prueba",
  });

  const contextoOperadora = await browser.newContext();
  const paginaOperadora = await contextoOperadora.newPage();
  await iniciarSesion(paginaOperadora, operadora.correo, operadora.clave);
  await paginaOperadora.goto("/consola");

  await iniciarSesion(page, admin.correo, admin.clave);
  const { rows: posicion } = await db.query<{ previos: number }>(
    "SELECT count(*)::int AS previos FROM public.usuario WHERE nombre_visible < $1",
    [nombreOperadora],
  );
  const pagina = Math.floor((posicion[0]?.previos ?? 0) / 50) + 1;
  await page.goto(`/admin/usuarios?pagina=${pagina}`);

  const fila = page.getByRole("row").filter({ hasText: operadora.correo });
  await fila.getByText("Gestionar cuenta").click();
  await fila.getByRole("checkbox").check();
  const respuesta = page.waitForResponse(
    (resp) => resp.request().method() === "POST" && /\/admin\/usuarios\/[^/]+\/restablecer-clave$/.test(new URL(resp.url()).pathname),
  );
  await fila.getByRole("button", { name: `Restablecer contraseña de ${nombreOperadora}` }).click();
  expect((await respuesta).status()).toBe(200);
  const claveReset = (await page.getByTestId("clave-temporal").textContent())?.trim() ?? "";

  await paginaOperadora.reload();
  await expect(paginaOperadora).toHaveURL(/\/login/);

  await iniciarSesion(paginaOperadora, operadora.correo, claveReset);
  await expect(paginaOperadora).toHaveURL(/\/cuenta\/clave/);
  await contextoOperadora.close();
});
