import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

// KIN-023 (CP-08): sin conexión, controles y entrega van a la cola; al reconectar, todo llega a la base real
// dentro de 60 s. Sin page.route: el servidor, el RPC y Postgres son los reales.
const CORREO_TRIPULACION = "kin023-sync.e2e@kintumed.local";
const PLAZO_SINCRONIZACION_MS = 60_000;

let db: pg.Client | null = null;
let tripulacion: UsuarioSintetico | null = null;
let atencionId: string | null = null;

const contarControles = async (): Promise<number> => {
  const { rows } = await db!.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM public.control_signos
     WHERE atencion_id = $1 AND registrado_por = $2`,
    [atencionId, tripulacion!.id],
  );
  return rows[0].total;
};

const contarHitosEntrega = async (): Promise<number> => {
  const { rows } = await db!.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM public.hito_atencion h
     JOIN public.tipo_hito t ON t.id = h.tipo_hito_id
     WHERE h.atencion_id = $1 AND t.codigo = 'entrega'`,
    [atencionId],
  );
  return rows[0].total;
};

const contarEntregas = async (): Promise<number> => {
  const { rows } = await db!.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM public.entrega_paciente WHERE atencion_id = $1",
    [atencionId],
  );
  return rows[0].total;
};

const estadoAtencion = async (): Promise<string | undefined> => {
  const { rows } = await db!.query<{ estado: string }>(
    "SELECT estado FROM public.atencion_traslado WHERE id = $1",
    [atencionId],
  );
  return rows[0]?.estado;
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
    nombre: "Tripulación sintética KIN-023 E2E",
    cargo: "Tripulante de prueba",
  });

  // Atención en curso con hitos hasta recepción (orden 3): transporte y llegada se registran en línea.
  // Se toma la de número más bajo; el E2E de entrega toma la más alta, así no se pisan.
  const { rows } = await db.query<{ id: string; ultimo: number | null }>(
    `SELECT a.id::text AS id,
       (SELECT max(t.orden) FROM public.hito_atencion h JOIN public.tipo_hito t ON t.id = h.tipo_hito_id
        WHERE h.atencion_id = a.id) AS ultimo
     FROM public.atencion_traslado a
     WHERE a.estado = 'en_curso'
     ORDER BY a.numero_fat, a.id
     LIMIT 1`,
  );
  if (!rows[0]) throw new Error("Falta una atención en curso sintética; ejecute pnpm db:seed.");
  if (rows[0].ultimo !== 3) {
    throw new Error(
      `Precondición CP-08: la atención ${rows[0].id} debe tener el último hito en orden 3 (recepción) ` +
        `y tiene ${rows[0].ultimo}. Reconstruya la base local.`,
    );
  }
  atencionId = rows[0].id;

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

test("CP-08: sin conexión, 2 controles y la entrega llegan a la base al reconectar en menos de 60 s", async ({
  context,
  page,
}) => {
  test.setTimeout(3 * 60_000);
  await iniciarSesion(page, tripulacion!.correo, tripulacion!.clave);
  await page.goto(`/pwa/atencion/${atencionId}`);
  await expect(page.getByRole("heading", { name: "Control de signos" })).toBeVisible();

  // En línea: transporte y llegada desde la ficha real, para llegar a la entrega.
  await registrarHito(page, "transporte");
  await registrarHito(page, "llegada");
  await page.reload();
  await expect(page.getByRole("button", { name: "Registrar control" })).toBeEnabled();
  await expect(page.locator("#entrega-enviar")).toBeEnabled();

  const controlesAntes = await contarControles();
  const entregasAntes = await contarEntregas();
  const hitosEntregaAntes = await contarHitosEntrega();

  // Sin conexión: todo se encola en el dispositivo.
  await context.setOffline(true);
  for (const glasgow of ["14", "13"]) {
    await page.locator("#control-glasgow").fill(glasgow);
    await page.getByRole("button", { name: "Registrar control" }).click();
    await expect(
      page.getByText("Control registrado en este dispositivo: pendiente de sincronizar.").last(),
    ).toBeVisible();
    await page.locator("#control-glasgow").fill("");
  }
  await page.locator("#entrega-recintoId").selectOption({ index: 1 });
  await page.locator("#entrega-receptorNombre").fill("Ana Sintética");
  await page.locator("#entrega-receptorCargo").fill("Enfermera sintética");
  await page.locator("#entrega-conforme").check();
  await page.locator("#entrega-enviar").click();
  await expect(
    page.getByText("Recepción confirmada en este dispositivo: pendiente de sincronizar."),
  ).toBeVisible();

  // Nada llegó al servidor mientras no había red.
  expect(await contarControles()).toBe(controlesAntes);
  expect(await contarEntregas()).toBe(entregasAntes);

  // Reconexión: el reloj corre desde aquí hasta que la base muestra todo.
  const inicioReconexion = Date.now();
  await context.setOffline(false);
  await expect
    .poll(async () => (await contarControles()) - controlesAntes, { timeout: PLAZO_SINCRONIZACION_MS })
    .toBe(2);
  await expect
    .poll(() => contarEntregas(), { timeout: PLAZO_SINCRONIZACION_MS })
    .toBe(entregasAntes + 1);
  await expect.poll(() => estadoAtencion(), { timeout: PLAZO_SINCRONIZACION_MS }).toBe("entregada");
  const transcurrido = Date.now() - inicioReconexion;

  // 0 duplicados: exactamente los registros encolados, ni uno más.
  expect(await contarControles()).toBe(controlesAntes + 2);
  expect(await contarHitosEntrega()).toBe(hitosEntregaAntes + 1);
  expect(await contarEntregas()).toBe(entregasAntes + 1);
  expect(transcurrido).toBeLessThanOrEqual(PLAZO_SINCRONIZACION_MS);
});
