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

test("CU-02: recupera el borrador y el mismo folio al perder la respuesta del alta", async ({ page }) => {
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
  await page.getByLabel("Observaciones (opcional)").fill("traslado de prueba");
  await page.getByLabel("Cargo del solicitante (opcional)").fill("coordinación de turno");
  await page.getByLabel("Días de espera (opcional)").fill("0");
  await page.getByLabel("Edad sintética (opcional)").fill("42");
  await page.getByLabel("Previsión sintética (opcional)").fill("Fonasa B");
  await page.getByLabel("Registro diferido (origen en papel)").check();

  const grupo = page.getByRole("group", { name: /Requerimientos y condiciones/ });
  await expect(grupo).toBeVisible();
  const casillas = grupo.getByRole("checkbox");
  expect(await casillas.count()).toBeGreaterThanOrEqual(2);
  await casillas.nth(0).check();
  await casillas.nth(1).check();
  await expectSinViolacionesAxe(page);

  const operaciones: string[] = [];
  let respuestaPerdida: { estado: number; folio: number } | undefined;
  await page.route("**/api/solicitudes", async (route) => {
    operaciones.push(route.request().headers()["idempotency-key"] ?? "");
    if (operaciones.length > 1) {
      await route.continue();
      return;
    }
    const respuesta = await route.fetch();
    respuestaPerdida = { estado: respuesta.status(), folio: (await respuesta.json()).folio };
    await route.abort("internetdisconnected");
  });

  await page.locator("form").filter({ has: page.getByRole("button", { name: "Registrar solicitud" }) })
    .evaluate((form: HTMLFormElement) => {
      form.requestSubmit();
      form.requestSubmit();
    });
  await expect(page.getByRole("alert")).toContainText("No se pudo registrar la solicitud");
  expect(operaciones).toHaveLength(1);
  expect(respuestaPerdida?.estado).toBe(201);
  await page.reload();
  await expect(page.getByLabel(/Código sintético del paciente/)).toHaveValue("PAC-820001");
  await expect(page.getByLabel("Observaciones (opcional)")).toHaveValue("traslado de prueba");
  await expect(page.getByLabel("Cargo del solicitante (opcional)")).toHaveValue("coordinación de turno");
  await expect(page.getByLabel("Días de espera (opcional)")).toHaveValue("0");
  await expect(page.getByLabel("Edad sintética (opcional)")).toHaveValue("42");
  await expect(page.getByLabel("Previsión sintética (opcional)")).toHaveValue("Fonasa B");
  await expect(page.getByLabel("Registro diferido (origen en papel)")).toBeChecked();
  await expect(casillas.nth(0)).toBeChecked();
  await expect(casillas.nth(1)).toBeChecked();

  await page.getByRole("button", { name: "Registrar solicitud" }).click();
  await expect(page.getByRole("status")).toContainText(`Solicitud registrada. Folio N.º ${respuestaPerdida?.folio}.`);
  expect(operaciones[0]).toMatch(/^[a-f0-9-]{36}$/i);
  expect(operaciones).toEqual([operaciones[0], operaciones[0]]);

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
  const sintesis = await db.query(
    `SELECT p.edad, p.prevision, p.es_sintetico, s.registro_diferido
     FROM public.solicitud_traslado s JOIN public.paciente p ON p.id = s.paciente_id
     WHERE s.id = $1`,
    [solicitudId],
  );
  expect(sintesis.rows).toEqual([{ edad: 42, prevision: "Fonasa B", es_sintetico: true, registro_diferido: true }]);
  const logistica = await db.query(
    "SELECT solicitante_cargo, dias_espera FROM public.solicitud_traslado WHERE id = $1",
    [solicitudId],
  );
  expect(logistica.rows).toEqual([{ solicitante_cargo: "coordinación de turno", dias_espera: 0 }]);

  await page.reload();
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await expect(page.getByLabel(/Código sintético del paciente/)).toHaveValue("");
  await expect(casillas.nth(0)).not.toBeChecked();
});

test("CU-02: conserva el borrador parcial y descarta texto con apariencia de dato personal", async ({ page }) => {
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await page.goto("/consola/solicitudes/nueva");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByLabel(/Código sintético del paciente/).fill("PAC-82");
  await page.getByLabel("Observaciones (opcional)").fill("Nombre Ejemplo");
  const almacenado = await page.evaluate(() => Object.values(sessionStorage).join("\n"));
  expect(almacenado).not.toContain("Nombre Ejemplo");
  await page.reload();
  await expect(page.getByLabel(/Código sintético del paciente/)).toHaveValue("PAC-82");
  await expect(page.getByLabel("Observaciones (opcional)")).toHaveValue("");
});

test("CU-02: muestra la fecha y hora actuales de Chile al abrir el alta", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await page.goto("/consola/solicitudes/nueva");

  const fecha = page.getByRole("group", { name: "Fecha y hora actuales" }).locator("time");
  await expect(fecha).toBeVisible();
  await expect(fecha).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  await expect(fecha).toHaveText(/\d{2}-\d{2}-\d{4}.+\d{2}:\d{2}/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("la consola permite copiar el contexto de soporte con teclado", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await page.goto("/consola/solicitudes/nueva?prueba=detalle-sintetico");

  const abrir = page.getByRole("button", { name: "Reportar problema" });
  await abrir.press("Enter");
  const dialogo = page.getByRole("dialog", { name: "Reportar problema" });
  const datos = dialogo.getByLabel("Contexto del reporte");
  await expect(datos).toHaveValue(/Ruta: \/consola\/solicitudes\/nueva\nHora UTC: .+Z/);
  expect(await datos.inputValue()).not.toContain("detalle-sintetico");
  await dialogo.getByRole("button", { name: "Copiar datos" }).click();
  await expect(dialogo.getByRole("status")).toHaveText("Datos copiados.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await datos.inputValue());
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();
  await expect(abrir).toBeFocused();
});
