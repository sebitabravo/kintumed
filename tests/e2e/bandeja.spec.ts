// Bandeja en tiempo real (KIN-011, CU-08, KPI-S3). Datos sintéticos: cada solicitud lleva
// una marca propia y una fecha futura aislada para no depender del tamaño de la semilla.
import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion } from "./_sesion";

const CORREO_OPERADORA = "operadora.bandeja.e2e@kintumed.local";
const CAPTURAS = join(tmpdir(), "kintumed-e2e-capturas");
const FECHA_BANDEJA = "2099-12-31";
const RECIBIDA_EN = `${FECHA_BANDEJA}T12:00:00.000Z`;
const CONSULTA_BANDEJA = `/consola/solicitudes?desde=${FECHA_BANDEJA}&hasta=${FECHA_BANDEJA}`;
const MARCA_BASE = "E2E KIN-011";
const MARCA = `${MARCA_BASE} ${randomUUID()}`;

let db: pg.Client;
let operadoraId = "";
let clave = "";
let claveId = 0;
const solicitudes: string[] = [];
const pacientes: string[] = [];

const consultar = async <T extends pg.QueryResultRow>(
  sql: string,
  valores: unknown[] = [],
): Promise<T[]> => (await db.query<T>(sql, valores)).rows;

const crearPaciente = async (): Promise<string> => {
  const [paciente] = await consultar<{ id: string }>(
    `INSERT INTO public.paciente (codigo_sintetico, es_sintetico, prevision, edad)
     VALUES ($1, TRUE, 'sintética', 40) RETURNING id`,
    [`PAC-9${randomInt(10_000, 99_999)}`],
  );
  const id = paciente?.id ?? "";
  pacientes.push(id);
  return id;
};

const crearSolicitud = async (
  estado = "registrada",
  pacienteExistente?: string,
): Promise<{ id: string; folio: number }> => {
  const pacienteId = pacienteExistente ?? (await crearPaciente());
  const [fila] = await consultar<{ id: string; folio: number }>(
    `INSERT INTO public.solicitud_traslado
       (recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
        destino_solicitado_id, tipo_movil_req_id, estado, observaciones, creada_en)
     VALUES ($1,
             (SELECT id FROM public.via_ingreso ORDER BY id LIMIT 1),
             $2, $3,
             (SELECT id FROM public.servicio ORDER BY id LIMIT 1),
             $4,
             (SELECT id FROM public.recinto ORDER BY id LIMIT 1),
             (SELECT id FROM public.tipo_movil ORDER BY id LIMIT 1),
             $5, $6, $1)
     RETURNING id, folio`,
    [RECIBIDA_EN, operadoraId, claveId, pacienteId, estado, MARCA],
  );
  const id = fila?.id ?? "";
  solicitudes.push(id);
  return { id, folio: Number(fila?.folio ?? 0) };
};

const abrirBandeja = async (page: Page, ruta = CONSULTA_BANDEJA): Promise<void> => {
  await page.goto(ruta);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
};

const limpiarSolicitudes = async (): Promise<void> => {
  for (const id of solicitudes.splice(0)) {
    await db.query("DELETE FROM public.solicitud_traslado WHERE id = $1", [id]);
  }
  for (const id of pacientes.splice(0)) {
    await db.query("DELETE FROM public.paciente WHERE id = $1", [id]);
  }
};

const limpiarMarcadas = async (): Promise<void> => {
  const patron = `${MARCA_BASE}%`;
  const { rows } = await db.query<{ paciente_id: string }>(
    "SELECT paciente_id FROM public.solicitud_traslado WHERE observaciones LIKE $1",
    [patron],
  );
  await db.query("DELETE FROM public.solicitud_traslado WHERE observaciones LIKE $1", [patron]);
  for (const { paciente_id } of rows) {
    await db.query("DELETE FROM public.paciente WHERE id = $1", [paciente_id]);
  }
};

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  mkdirSync(CAPTURAS, { recursive: true });

  // Por si una corrida anterior falló antes del teardown. La marca es exclusiva de este spec.
  await limpiarMarcadas();

  const operadora = await asegurarUsuarioSintetico(db, {
    correo: CORREO_OPERADORA,
    rol: "operadora",
    nombre: "Operadora sintética E2E",
    cargo: "Operadora",
  });
  operadoraId = operadora.id;
  clave = operadora.clave;

  // D-52: la clave que requiere cama es un metadato, no un id fijo. Se elige una sin cama para
  // ejercitar la acción "Programar traslado" sin depender del catálogo histórico.
  const [filaClave] = await consultar<{ id: number }>(
    "SELECT id FROM public.clave_traslado WHERE vigente AND requiere_cama = FALSE ORDER BY id LIMIT 1",
  );
  claveId = filaClave?.id ?? 0;
  if (!claveId) throw new Error("Falta una clave vigente sin cama para el E2E.");
});

test.afterEach(async () => {
  await limpiarSolicitudes();
});

test.afterAll(async () => {
  await limpiarSolicitudes();
  await limpiarMarcadas();
  await db.end();
});

test("muestra propietario y próxima acción, busca por folio y rechaza identidad", async ({ page }) => {
  const { id, folio } = await crearSolicitud();
  await iniciarSesion(page, CORREO_OPERADORA, clave);
  await abrirBandeja(page);

  const fila = page.locator(`[data-testid="bandeja-fila-${id}"]:visible`);
  await expect(fila).toContainText("Registrada");
  await expect(fila).toContainText("Operadora");
  await expect(fila).toContainText("Programar traslado");

  await page.getByLabel("Buscar").fill(String(folio));
  await page.getByRole("button", { name: "Filtrar" }).click();
  await page.waitForURL(new RegExp(`q=${folio}`));
  await expect(fila).toBeVisible();

  const respuesta = await page.goto("/consola/solicitudes?q=00.000.000-0");
  expect(respuesta?.status()).toBe(400);
  await expect(page.getByText(/No se busca por nombre ni RUT/).first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText("00.000.000-0");
});

test("pagina de a 20 y muestra tarjetas sin scroll horizontal a 320 px", async ({ page }) => {
  const pacienteId = await crearPaciente();
  for (let indice = 0; indice < 21; indice += 1) {
    await crearSolicitud("registrada", pacienteId);
  }

  await page.setViewportSize({ width: 320, height: 800 });
  await iniciarSesion(page, CORREO_OPERADORA, clave);
  await abrirBandeja(page);

  const visibles = page.locator('[data-testid^="bandeja-fila-"]:visible');
  const idsVisibles = async (): Promise<string[]> =>
    visibles.evaluateAll((filas) =>
      filas.map((fila) => fila.getAttribute("data-testid")?.replace("bandeja-fila-", "") ?? ""),
    );

  await expect(visibles).toHaveCount(20);
  await expect(page.getByText("Página 1 de 2")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `${CAPTURAS}/bandeja-320-pagina-1.png`, fullPage: true });
  const paginaUno = await idsVisibles();

  await page.getByRole("link", { name: "Siguiente" }).click();
  await page.waitForURL(/pagina=2/);
  await expect(page.getByText("Página 2 de 2")).toBeVisible();
  await expect(visibles).toHaveCount(1);
  const paginaDos = await idsVisibles();

  // Con 21 filas y el mismo `recibida_en`, el desempate por id debe evitar repetir u omitir filas.
  expect(paginaDos.filter((id) => paginaUno.includes(id))).toEqual([]);
  expect(new Set([...paginaUno, ...paginaDos]).size).toBe(21);
  await page.screenshot({ path: `${CAPTURAS}/bandeja-320-pagina-2.png`, fullPage: true });
});

test("la tabla de 7 columnas no desborda a 1024 px y usa tarjetas", async ({ page }) => {
  await crearSolicitud();
  await page.setViewportSize({ width: 1024, height: 900 });
  await iniciarSesion(page, CORREO_OPERADORA, clave);
  await abrirBandeja(page);

  await expect(page.locator('[data-testid^="bandeja-fila-"]:visible')).toHaveCount(1);
  await expect(page.locator("table")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator("table")).toBeVisible();
  await expect(page.locator('[data-testid^="bandeja-fila-"]:visible')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("KPI-S3: una solicitud nueva y su cambio se ven en la bandeja en 5 s", async ({ page }) => {
  await iniciarSesion(page, CORREO_OPERADORA, clave);
  await abrirBandeja(page);

  await expect(page.getByTestId("bandeja-estado-vivo")).toHaveText("Actualización en vivo activa.", {
    timeout: 15_000,
  });

  // El INSERT también debe llegar por Realtime; la solicitud se crea después de abrir la bandeja.
  const inicioInsercion = Date.now();
  const { id } = await crearSolicitud();
  const fila = page.locator(`[data-testid="bandeja-fila-${id}"]:visible`);
  await expect(fila).toBeVisible({ timeout: 5000 });
  expect(Date.now() - inicioInsercion).toBeLessThanOrEqual(5000);
  await expect(page.getByTestId("bandeja-resumen-cambios")).toHaveText(
    "1 solicitudes nuevas o cambiadas",
    { timeout: 5000 },
  );
  await expect(fila.getByText("Registrada")).toBeVisible();

  const inicio = Date.now();
  const respuesta = await page.evaluate(async (solicitudId) => {
    const r = await fetch("/api/solicitudes/evaluacion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        solicitudId,
        accion: "programar",
        programadaPara: "2027-01-01T13:00:00.000Z",
      }),
    });
    return { status: r.status, cuerpo: await r.json() };
  }, id);

  expect(respuesta.status).toBe(201);
  await expect(fila.getByText("Programada")).toBeVisible({ timeout: 5000 });
  expect(Date.now() - inicio).toBeLessThanOrEqual(5000);
  await page.screenshot({ path: `${CAPTURAS}/bandeja-1280-programada.png`, fullPage: true });
});
