// KIN-MFA (ASVS V4.3.1): segundo factor TOTP con Supabase Auth. Datos sintéticos; requiere el stack local.
import { expect, test } from "@playwright/test";
import pg from "pg";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import {
  asegurarUsuarioSintetico,
  codigoTotpActual,
  iniciarSesion,
  secretoTotpDe,
  type UsuarioSintetico,
} from "./_sesion";

let db: pg.Client;
let operadoraSinFactor: UsuarioSintetico;
let operadoraConFactor: UsuarioSintetico;
let adminSinFactor: UsuarioSintetico;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const datos = { nombre: "Cuenta sintética MFA", cargo: "Prueba sintética MFA" };
  operadoraSinFactor = await asegurarUsuarioSintetico(db, { correo: "operadora.mfa.e2e@kintumed.local", rol: "operadora", ...datos });
  operadoraConFactor = await asegurarUsuarioSintetico(
    db,
    { correo: "operadora.mfa.factor.e2e@kintumed.local", rol: "operadora", ...datos },
    { conSegundoFactor: true },
  );
  adminSinFactor = await asegurarUsuarioSintetico(
    db,
    { correo: "admin.mfa.e2e@kintumed.local", rol: "admin", ...datos },
    { sinSegundoFactor: true },
  );
});

test.afterAll(async () => {
  await db.end();
});

test("enrola un factor desde la cuenta, lo confirma con el código y lo lista", async ({ page }) => {
  await iniciarSesion(page, operadoraSinFactor.correo, operadoraSinFactor.clave);
  await page.goto("/cuenta/mfa");

  await page.getByTestId("mfa-generar").click();
  const secreto = page.getByTestId("mfa-secreto");
  await expect(secreto).toBeVisible();
  await expect(page.locator("[data-mfa-qr] img")).toHaveAttribute("src", /^data:image\/svg\+xml/);

  await page.locator("#codigo-alta").fill(await codigoTotpActual((await secreto.innerText()).trim()));
  await page.getByRole("button", { name: "Confirmar y activar" }).click();

  await expect(page).toHaveURL(/\/cuenta\/mfa\?estado=activada$/);
  await expect(page.getByText("Verificación en dos pasos activada")).toBeVisible();
  await expect(page.getByRole("button", { name: "Quitar verificación" })).toBeVisible();
});

test("pide el código al iniciar sesión, rechaza uno incorrecto y acepta el correcto", async ({ page }) => {
  await page.goto("/login");
  await page.locator("#email").fill(operadoraConFactor.correo);
  await page.locator("#password").fill(operadoraConFactor.clave);
  await page.getByTestId("login-submit-button").click();
  await expect(page).toHaveURL(/\/login\/mfa$/);

  await page.locator("#codigo").fill("000000");
  await page.getByTestId("mfa-submit-button").click();
  await expect(page).toHaveURL(/\/login\/mfa\?error=codigo_invalido$/);
  await expect(page.getByRole("alert")).toContainText("no es válido");

  await page.locator("#codigo").fill(await codigoTotpActual(secretoTotpDe(operadoraConFactor.correo)));
  await page.getByTestId("mfa-submit-button").click();
  await expect(page).toHaveURL(/\/consola/);
});

test("un administrador sin factor queda en la cuenta para activarlo y no entra a /admin", async ({ page }) => {
  await iniciarSesion(page, adminSinFactor.correo, adminSinFactor.clave);
  await expect(page).toHaveURL(/\/cuenta\/mfa\?motivo=mfa_requerido$/);
  await expect(page.getByText("Para administrar Kintumed debe activar la verificación en dos pasos")).toBeVisible();
  await expectSinViolacionesAxe(page);

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/cuenta\/mfa\?motivo=mfa_requerido$/);

  const origen = new URL(page.url()).origin;
  const respuesta = await page.request.post("/api/admin/usuarios", { headers: { Origin: origen }, data: {} });
  expect(respuesta.status()).toBe(403);
  expect(await respuesta.json()).toEqual({ error: "mfa_requerido" });
});
