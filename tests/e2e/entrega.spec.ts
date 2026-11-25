import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const CORREO_TRIPULACION = "kin020-entrega.e2e@kintumed.local";
const TIEMPO_SINCRONIZACION_MS = 60_000;

let db: pg.Client | null = null;
let tripulacion: UsuarioSintetico | null = null;
let atencionId: string | null = null;

const estadoAtencion = async (): Promise<string | undefined> => {
  const { rows } = await db!.query<{ estado: string }>(
    "SELECT estado FROM public.atencion_traslado WHERE id = $1",
    [atencionId],
  );
  return rows[0]?.estado;
};

const contarEntregas = async (): Promise<number> => {
  const { rows } = await db!.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM public.entrega_paciente WHERE atencion_id = $1",
    [atencionId],
  );
  return rows[0].total;
};

// KIN-025: el hito va a la cola local (RF-38); la espera termina con la respuesta de /api/sync.
const registrarHito = async (page: Page, etiqueta: string): Promise<void> => {
  const boton = page.getByRole("button", { name: `Registrar ${etiqueta}` });
  await expect(boton).toBeEnabled();
  await Promise.all([
    page.waitForResponse(
      (respuesta) =>
        respuesta.url().includes("/api/sync") &&
        respuesta.request().method() === "POST" &&
        respuesta.status() === 200,
    ),
    boton.click(),
  ]);
};

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  tripulacion = await asegurarUsuarioSintetico(db, {
    correo: CORREO_TRIPULACION,
    rol: "tripulacion",
    nombre: "Tripulación sintética KIN-020 E2E",
    cargo: "Tripulante de prueba",
  });

  // Atención en curso con el número más alto: los demás E2E toman la primera en ruta.
  const { rows } = await db.query<{ id: string }>(
    `SELECT id::text AS id FROM public.atencion_traslado
     WHERE estado = 'en_curso' ORDER BY numero_fat DESC, id DESC LIMIT 1`,
  );
  atencionId = rows[0]?.id ?? null;
  if (!atencionId) throw new Error("Falta una atención en curso sintética; ejecute pnpm db:seed.");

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
  await expect(page.getByRole("heading", { name: "Entrega y receptor" })).toBeVisible();
});

// Orden: los casos sin mutación van primero; el registro en línea deja la atención entregada.

test("rechaza un RUT en el nombre del receptor y enfoca el campo (filtro PII, D-14)", async ({ page }) => {
  await page.locator("#entrega-receptorNombre").fill("Ana 12.345.678-5");
  await page.locator("#entrega-receptorCargo").fill("Enfermera sintética");
  await page.locator("#entrega-enviar").click();

  await expect(page.getByText("El nombre no debe incluir RUN.")).toBeVisible();
  await expect(page.locator("#entrega-receptorNombre")).toBeFocused();
  await expect(page.locator("#entrega-receptorNombre")).toHaveAttribute("aria-invalid", "true");
});

test("el hito Entrega no tiene botón en la secuencia (D-105, P-3)", async ({ page }) => {
  await expect(page.locator('button[aria-label="Registrar entrega"]')).toHaveCount(0);
  await expect(page.locator("#entrega-enviar")).toBeVisible();
});

test("registra la entrega en línea: hito y receptor llegan a la base (CU-20, HU-04)", async ({ page }) => {
  await registrarHito(page, "transporte");
  await registrarHito(page, "llegada");
  await page.reload();
  await expect(page.locator("#entrega-enviar")).toBeEnabled();

  await page.locator("#entrega-receptorNombre").fill("Ana Sintética");
  await page.locator("#entrega-receptorCargo").fill("Enfermera sintética");
  await page.locator("#entrega-conforme").check();
  await page.locator("#entrega-enviar").click();

  await expect(
    page.getByText("Recepción confirmada en este dispositivo: pendiente de sincronizar."),
  ).toBeVisible();
  await expect(page.getByText("Recepción confirmada. Enviado al servidor.")).toBeVisible({
    timeout: TIEMPO_SINCRONIZACION_MS,
  });
  await expect
    .poll(() => contarEntregas(), { timeout: TIEMPO_SINCRONIZACION_MS })
    .toBe(1);
  await expect.poll(() => estadoAtencion(), { timeout: TIEMPO_SINCRONIZACION_MS }).toBe("entregada");
  await page.reload();
  await expect(page.getByText("La entrega y el receptor ya están registrados.")).toBeVisible();
  await expect(page.locator("#entrega-enviar")).toHaveCount(0);
});
