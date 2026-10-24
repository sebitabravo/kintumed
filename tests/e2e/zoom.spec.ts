import pg from "pg";
import { expect, test } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion } from "./_sesion";

// Zoom 200 %: viewport de 640 CSS px con el texto al doble. Los campos deben apilarse para no recortar opciones.
const CORREO_OPERADORA = "zoom-operadora.e2e@kintumed.local";

let db: pg.Client;
let clave = "";
let correoEfectivo = CORREO_OPERADORA;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const operadora = await asegurarUsuarioSintetico(db, {
    correo: CORREO_OPERADORA,
    rol: "operadora",
    nombre: "Operadora zoom",
    cargo: "Operadora",
  });
  clave = operadora.clave;
  correoEfectivo = operadora.correo;
});

test.afterAll(async () => {
  await db.end();
});

test("con texto al 200 % los campos de la solicitud se apilan en una columna", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 800 });
  await iniciarSesion(page, correoEfectivo, clave);
  await page.goto("/consola/solicitudes/nueva");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });

  const claveTraslado = await page.getByLabel("Clave de traslado").boundingBox();
  const viaIngreso = await page.getByLabel("Vía de ingreso").boundingBox();
  expect(claveTraslado).not.toBeNull();
  expect(viaIngreso).not.toBeNull();
  expect(viaIngreso!.y).toBeGreaterThanOrEqual(claveTraslado!.y + claveTraslado!.height);
});
