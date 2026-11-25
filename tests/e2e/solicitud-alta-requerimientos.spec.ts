import pg from "pg";
import { expect, test } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

// CU-02 paso 3 y SP 1.1 (Informe 2): el alta registra los requerimientos y condiciones del paciente.
let db: pg.Client;
let operadora: UsuarioSintetico;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  operadora = await asegurarUsuarioSintetico(db, {
    correo: "operadora.alta-req.e2e@kintumed.local",
    rol: "operadora",
    nombre: "Operadora sintética alta con requerimientos",
    cargo: "Operadora",
  });
});

test.afterAll(async () => {
  await db?.end();
});

test("CU-02: registra la solicitud con requerimientos y condiciones elegidos", async ({ page }) => {
  test.setTimeout(120_000);
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await page.goto("/consola/solicitudes/nueva");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);

  const clave = await db.query<{ id: number }>(
    "SELECT id FROM public.clave_traslado WHERE vigente AND NOT requiere_cama ORDER BY id LIMIT 1",
  );
  const tipo = await db.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'");
  await page.getByLabel(/Código sintético del paciente/).fill("PAC-820001");
  await page.getByLabel("Clave de traslado").selectOption(String(clave.rows[0]!.id));
  await page.getByLabel("Vía de ingreso").selectOption({ index: 1 });
  await page.getByLabel("Servicio de origen").selectOption({ index: 1 });
  await page.getByLabel("Recinto de destino").selectOption({ index: 1 });
  await page.getByLabel("Tipo de móvil requerido").selectOption(String(tipo.rows[0]!.id));

  const grupo = page.getByRole("group", { name: /Requerimientos y condiciones/ });
  await expect(grupo).toBeVisible();
  const casillas = grupo.getByRole("checkbox");
  expect(await casillas.count()).toBeGreaterThanOrEqual(2);
  await casillas.nth(0).check();
  await casillas.nth(1).check();
  await expectSinViolacionesAxe(page);

  await page.getByRole("button", { name: "Registrar solicitud" }).click();
  await expect(page.getByRole("status")).toContainText("Solicitud registrada. Folio N.º");

  const enlace = await page.getByRole("link", { name: "Evaluar la solicitud" }).getAttribute("href");
  const solicitudId = enlace?.split("/").at(-1);
  expect(solicitudId).toMatch(/^[a-f0-9-]{36}$/i);
  const { rows } = await db.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM public.solicitud_requerimiento sr
     JOIN public.solicitud_traslado s ON s.id = sr.solicitud_id
     JOIN public.paciente p ON p.id = s.paciente_id
     WHERE s.id = $1 AND p.codigo_sintetico = 'PAC-820001'`,
    [solicitudId],
  );
  expect(rows[0]!.total).toBe(2);
});
