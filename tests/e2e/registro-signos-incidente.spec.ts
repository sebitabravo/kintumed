import pg from "pg";
import { expect, test } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const CORREO_TRIPULACION = "kin019-registro.e2e@kintumed.local";
const CORREO_OPERADORA = "operadora.kin071.e2e@kintumed.local";
const TIEMPO_SINCRONIZACION_MS = 60_000;

let db: pg.Client | null = null;
let tripulacion: UsuarioSintetico | null = null;
let atencionId: string | null = null;

const contarControles = async (glasgow: number): Promise<number> => {
  const { rows } = await db!.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM public.control_signos
     WHERE atencion_id = $1 AND registrado_por = $2 AND glasgow = $3`,
    [atencionId, tripulacion!.id, glasgow],
  );
  return rows[0].total;
};

const contarIncidentes = async (): Promise<number> => {
  const { rows } = await db!.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM public.incidente WHERE atencion_id = $1",
    [atencionId],
  );
  return rows[0].total;
};

const contarEventos = async (tipo: string): Promise<number> => {
  const { rows } = await db!.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM public.evento e
     JOIN public.atencion_traslado a ON a.solicitud_id = e.agregado_id
     WHERE e.tipo = $1 AND a.id = $2`,
    [tipo, atencionId],
  );
  return rows[0].total;
};

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  tripulacion = await asegurarUsuarioSintetico(db, {
    correo: CORREO_TRIPULACION,
    rol: "tripulacion",
    nombre: "Tripulación sintética KIN-019 E2E",
    cargo: "Tripulante de prueba",
  });

  // Solo atenciones en ruta: el formulario de controles e incidentes exige despachada o en_curso.
  const { rows } = await db.query<{ id: string }>(
    `SELECT id::text AS id FROM public.atencion_traslado
     WHERE estado IN ('despachada', 'en_curso') ORDER BY numero_fat, id LIMIT 1`,
  );
  atencionId = rows[0]?.id ?? null;
  if (!atencionId) throw new Error("Falta una atención en ruta sintética; ejecute pnpm db:seed.");

  await db.query(
    `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
     VALUES ($1, $2, 'tango')
     ON CONFLICT (atencion_id, usuario_id) DO NOTHING`,
    [atencionId, tripulacion.id],
  );
});

test.afterAll(async () => {
  if (db && atencionId && tripulacion) {
    await db.query(
      "DELETE FROM public.tripulante_atencion WHERE atencion_id = $1 AND usuario_id = $2",
      [atencionId, tripulacion.id],
    );
  }
  await db?.end();
});

test.beforeEach(async ({ page }) => {
  await iniciarSesion(page, tripulacion!.correo, tripulacion!.clave);
  await page.goto(`/pwa/atencion/${atencionId}`);
  await expect(page.getByRole("heading", { name: "Control de signos" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrar control" })).toBeEnabled();
});

test("registra un control en línea y llega a la base (CU-18)", async ({ page }) => {
  const antes = await contarControles(14);

  await page.locator("#control-glasgow").fill("14");
  await page.locator("#control-sat").fill("96");
  await page.getByRole("button", { name: "Registrar control" }).click();

  await expect(
    page.getByText("Control registrado en este dispositivo: pendiente de sincronizar."),
  ).toBeVisible();
  await expect
    .poll(() => contarControles(14), { timeout: TIEMPO_SINCRONIZACION_MS })
    .toBe(antes + 1);
});

test("rechaza Glasgow 18 con el rango y deja el foco en el campo (CP-07)", async ({ page }) => {
  await page.locator("#control-glasgow").fill("18");
  await page.getByRole("button", { name: "Registrar control" }).click();

  await expect(page.getByText("El puntaje Glasgow debe estar entre 3 y 15.")).toBeVisible();
  await expect(page.locator("#control-glasgow")).toBeFocused();
  await expect(page.locator("#control-glasgow")).toHaveAttribute("aria-invalid", "true");
});

test("registra un incidente sin conexión y lo sincroniza al volver la red (CU-19)", async ({
  page,
  context,
}) => {
  const antes = await contarIncidentes();

  await context.setOffline(true);
  await page.locator("#incidente-tipoIncidenteId").selectOption({ index: 1 });
  await page.locator("#incidente-impideContinuar").check();
  // RF-37: el incidente lleva descripción sintética.
  await page.locator("#incidente-descripcion").fill("Vía cortada sintética");
  await page.getByRole("button", { name: "Registrar incidente" }).click();

  await expect(
    page.getByText("Incidente registrado en este dispositivo: pendiente de sincronizar."),
  ).toBeVisible();

  await context.setOffline(false);
  await expect
    .poll(() => contarIncidentes(), { timeout: TIEMPO_SINCRONIZACION_MS })
    .toBe(antes + 1);
});

test("el incidente que impide continuar pide a la operadora suspender el traslado (CU-19, flujo alterno)", async ({
  page,
  browser,
}) => {
  const antes = await contarEventos("suspension_solicitada");

  await page.locator("#incidente-tipoIncidenteId").selectOption({ index: 1 });
  await page.locator("#incidente-impideContinuar").check();
  await page.locator("#incidente-descripcion").fill("Vía cortada sintética");
  await page.getByRole("button", { name: "Registrar incidente" }).click();

  await expect(
    page.getByText(/se pedirá a la operadora suspender el traslado|Se pidió a la operadora suspender el traslado/),
  ).toBeVisible();
  await expect
    .poll(() => contarEventos("suspension_solicitada"), { timeout: TIEMPO_SINCRONIZACION_MS })
    .toBe(antes + 1);

  const operadora = await asegurarUsuarioSintetico(db!, {
    correo: CORREO_OPERADORA,
    rol: "operadora",
    nombre: "Operadora sintética KIN-071 E2E",
    cargo: "Operadora",
  });
  const { rows } = await db!.query<{ solicitud_id: string; folio: number }>(
    `SELECT s.id::text AS solicitud_id, s.folio
     FROM public.atencion_traslado a JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
     WHERE a.id = $1`,
    [atencionId],
  );
  const contexto = await browser.newContext();
  try {
    const paginaOperadora = await contexto.newPage();
    await iniciarSesion(paginaOperadora, operadora.correo, operadora.clave);
    await paginaOperadora.goto(`/consola/solicitudes/${rows[0].solicitud_id}`);
    await expect(paginaOperadora.getByText(/Un incidente en ruta impide continuar el traslado/)).toBeVisible();
    await expect(paginaOperadora.getByRole("link", { name: "Ir a suspender el traslado" })).toBeVisible();

    // La vista por defecto no lista filas de tripulación (KIN-025), pero el aviso de la bandeja sí las muestra (D-129).
    await paginaOperadora.goto("/consola/solicitudes");
    await expect(paginaOperadora.getByText(/en ruta con un incidente que impide continuar/)).toBeVisible();
    await expect(paginaOperadora.getByRole("link", { name: `Folio N.º ${rows[0].folio}` })).toBeVisible();

    await paginaOperadora.goto(`/consola/solicitudes?propietario=todas&q=${rows[0].folio}`);
    await expect(paginaOperadora.getByText("Suspender: incidente impide continuar").first()).toBeVisible();
  } finally {
    await contexto.close();
  }
});
