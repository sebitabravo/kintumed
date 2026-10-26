import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { expect, test } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const CAPTURAS = join(tmpdir(), "kintumed-e2e-capturas");
const OBSERVACION = "Falla mecánica de prueba";
let db: pg.Client;
let operadora: UsuarioSintetico;
let tango: UsuarioSintetico;
let charly: UsuarioSintetico;
let baseId: number;
let movilId: number;
let tipoMovilId: number;
let claveId: number;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  mkdirSync(CAPTURAS, { recursive: true });
  const base = await db.query<{ id: number }>(
    `INSERT INTO public.base (id, codigo, nombre, vigente)
     SELECT n, 'B21-' || n, 'Base sintética KIN-021 ' || n, true FROM generate_series(32000, 32767) n
     WHERE NOT EXISTS (SELECT 1 FROM public.base WHERE id = n OR codigo = 'B21-' || n)
     ORDER BY n LIMIT 1 RETURNING id`,
  );
  baseId = base.rows[0]?.id;
  if (!baseId) throw new Error("No quedan identificadores para la base sintética KIN-021.");
  console.info(`KIN-021 base sintética: ${baseId}`);
  const tipo = await db.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'");
  tipoMovilId = tipo.rows[0]?.id;
  if (!tipoMovilId) throw new Error("Falta el tipo de móvil ATS.");
  const movil = await db.query<{ id: number }>(
    `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado, vigente)
     SELECT n, 'K21-' || n, $1, $2, 'disponible', true FROM generate_series(32000, 32767) n
     WHERE NOT EXISTS (SELECT 1 FROM public.movil WHERE id = n OR numero = 'K21-' || n)
     ORDER BY n LIMIT 1 RETURNING id`, [tipoMovilId, baseId],
  );
  movilId = movil.rows[0]?.id;
  if (!movilId) throw new Error("No quedan identificadores para el móvil sintético KIN-021.");
  console.info(`KIN-021 móvil sintético: ${movilId}`);
  const clave = await db.query<{ id: number }>(
    "SELECT id FROM public.clave_traslado WHERE vigente AND NOT requiere_cama ORDER BY id LIMIT 1",
  );
  claveId = clave.rows[0]?.id;
  if (!claveId) throw new Error("Falta una clave vigente que no requiera cama.");
  // El helper usa UUID y claves efímeras para aislar cuentas, no como resultados esperados.
  operadora = await asegurarUsuarioSintetico(db, {
    correo: "operadora.kin021.e2e@kintumed.local", rol: "operadora",
    nombre: "Operadora sintética KIN-021", cargo: "Operadora",
  });
  tango = await asegurarUsuarioSintetico(db, {
    correo: "tango.kin021.e2e@kintumed.local", rol: "tripulacion",
    nombre: "Tango sintético KIN-021", cargo: "Tripulación",
  });
  charly = await asegurarUsuarioSintetico(db, {
    correo: "charly.kin021.e2e@kintumed.local", rol: "tripulacion",
    nombre: "Charly sintético KIN-021", cargo: "Tripulación",
  });
});

test.afterAll(async () => { await db?.end(); });

test("CP-10: suspensión requiere motivo y avisa a la tripulación", async ({ page, browser }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await page.goto("/consola/solicitudes/nueva");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByLabel(/Código sintético del paciente/).fill(`PAC-${800000 + baseId}`);
  await page.getByLabel("Clave de traslado").selectOption(String(claveId));
  await page.getByLabel("Vía de ingreso").selectOption({ index: 1 });
  await page.getByLabel("Servicio de origen").selectOption({ index: 1 });
  await page.getByLabel("Recinto de destino").selectOption({ index: 1 });
  await page.getByLabel("Tipo de móvil requerido").selectOption(String(tipoMovilId));
  await page.getByRole("button", { name: "Registrar solicitud" }).click();
  await expect(page.getByRole("status")).toContainText("Solicitud registrada. Folio N.º");
  const href = await page.getByRole("link", { name: "Evaluar la solicitud" }).getAttribute("href");
  expect(href).toMatch(/^\/consola\/solicitudes\/[0-9a-f-]{36}$/i);
  const solicitudId = href!.split("/").at(-1)!;
  await page.goto(href!);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByLabel("Programar traslado").check();
  await page.getByLabel("Fecha y hora de la programación").fill("2099-12-31T12:00");
  await page.getByRole("button", { name: "Programar traslado", exact: true }).click();
  await expect(page.getByText("Estado: Programada")).toBeVisible();

  const despacho = await page.request.post("/api/solicitudes/despacho", {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      solicitudId, movilId,
      tripulacion: [{ usuarioId: tango.id, funcion: "tango" }, { usuarioId: charly.id, funcion: "charly" }],
    },
  });
  expect(despacho.status(), "despacho mediante endpoint normal").toBe(201);
  const { atencion } = await despacho.json() as { atencion: { id: string } };
  console.info(`KIN-021 solicitud sintética: ${solicitudId}; atención sintética: ${atencion.id}`);
  await page.reload();
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await expect(page.getByText("Estado: Despachada")).toBeVisible();
  const suspender = page.getByRole("button", { name: "Suspender traslado" });
  await expect(suspender).toBeDisabled();
  await expect(page.getByText("Seleccione un motivo para habilitar la suspensión.")).toBeVisible();
  await page.getByLabel("Motivo de la suspensión").selectOption({ label: "móvil" });
  await page.getByLabel("Observación (opcional)").fill(OBSERVACION);
  await expect(suspender).toBeEnabled();
  await suspender.click();
  await expect(page.getByText("Estado: Suspendida")).toBeVisible();
  await expect(page.getByText("Motivo de la suspensión: móvil")).toBeVisible();
  await expect(page.getByText(`Observación de la suspensión: ${OBSERVACION}`)).toBeVisible();
  await expectSinViolacionesAxe(page);
  await page.screenshot({ path: join(CAPTURAS, "kin021-operadora-suspendida.png"), fullPage: true });

  const crewContext = await browser.newContext({
    baseURL: "http://127.0.0.1:4331", viewport: { width: 360, height: 800 },
  });
  try {
    const crewPage = await crewContext.newPage();
    await iniciarSesion(crewPage, tango.correo, tango.clave);
    await crewPage.goto(`/pwa/atenciones/${atencion.id}`);
    await expect(crewPage.getByText("Traslado suspendido", { exact: true })).toBeVisible();
    await expect(crewPage.getByText("Motivo: móvil.")).toBeVisible();
    await expect(crewPage.getByText(OBSERVACION)).toHaveCount(0);
    await expectSinViolacionesAxe(crewPage);
    await crewPage.screenshot({ path: join(CAPTURAS, "kin021-tripulacion-aviso.png"), fullPage: true });
  } finally {
    await crewContext.close();
  }
});
