import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

// KIN-025 (#31): regreso → en base → disponible → cierre desde la PWA (CU-21, CU-23, RF-38, Fig. 9).
// El servidor, el RPC y Postgres son los reales; no se simulan respuestas.
const CORREO_TRIPULACION = "kin025-cierre.e2e@kintumed.local";
const PLAZO_SINCRONIZACION_MS = 60_000;

let db: pg.Client | null = null;
let tripulacion: UsuarioSintetico | null = null;
// A: recorrido completo sin conexión. B: se le quita el control de signos para ejercitar CU-23.
let atencionA: string | null = null;
let atencionB: string | null = null;

type Fila = { atencion: string; solicitud: string; movil: string };

const leerEstado = async (atencionId: string): Promise<Fila | undefined> => {
  const { rows } = await db!.query<Fila>(
    `SELECT a.estado AS atencion, s.estado AS solicitud, m.estado AS movil
     FROM public.atencion_traslado a
     JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
     JOIN public.movil m ON m.id = a.movil_id
     WHERE a.id = $1`,
    [atencionId],
  );
  return rows[0];
};

const contarEventos = async (atencionId: string, tipo: string): Promise<number> => {
  const { rows } = await db!.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1 AND tipo = $2",
    [atencionId, tipo],
  );
  return rows[0].total;
};

const AVISO_PENDIENTE = "guardado en este dispositivo: pendiente de sincronizar.";
const AVISO_SINCRONIZADO = "sincronizado y registrado.";

// Registra un hito en la cola local desde la ficha real; el servidor lo recibe al sincronizar.
// Con conexión el aviso pendiente dura décimas de segundo, así que también vale el ya sincronizado.
const encolarHito = async (
  page: Page,
  etiqueta: string,
  nombre: string,
  { conConexion }: { conConexion: boolean },
): Promise<void> => {
  const boton = page.getByRole("button", { name: `Registrar ${etiqueta}` });
  await expect(boton).toBeEnabled();
  await boton.click();
  const pendiente = page.getByText(`Hito ${nombre} ${AVISO_PENDIENTE}`);
  const sincronizado = page.getByText(`Hito ${nombre} ${AVISO_SINCRONIZADO}`);
  await expect(conConexion ? pendiente.or(sincronizado) : pendiente).toBeVisible();
};

const resumen = (page: Page) => page.getByRole("list", { name: "Resumen para el cierre" });

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  tripulacion = await asegurarUsuarioSintetico(db, {
    correo: CORREO_TRIPULACION,
    rol: "tripulacion",
    nombre: "Tripulación sintética KIN-025 E2E",
    cargo: "Tripulante de prueba",
  });

  // Entregadas sin hitos de regreso: otros E2E toman atenciones en curso, así que no se pisan.
  const { rows } = await db.query<{ id: string }>(
    `SELECT a.id::text AS id
     FROM public.atencion_traslado a
     JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
     WHERE a.estado = 'entregada' AND s.estado = 'entregada'
       AND NOT EXISTS (
         SELECT 1 FROM public.hito_atencion h JOIN public.tipo_hito t ON t.id = h.tipo_hito_id
         WHERE h.atencion_id = a.id AND t.codigo IN ('regreso', 'en_base', 'disponible'))
       AND EXISTS (SELECT 1 FROM public.entrega_paciente e WHERE e.atencion_id = a.id)
       AND EXISTS (SELECT 1 FROM public.control_signos c WHERE c.atencion_id = a.id)
     ORDER BY a.numero_fat DESC, a.id DESC
     LIMIT 2`,
  );
  if (rows.length < 2) throw new Error("Faltan atenciones entregadas sintéticas; ejecute pnpm db:seed.");
  [atencionA, atencionB] = [rows[0].id, rows[1].id];

  for (const id of [atencionA, atencionB]) {
    await db.query(
      `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
       VALUES ($1, $2, 'tango')
       ON CONFLICT (atencion_id, usuario_id) DO NOTHING`,
      [id, tripulacion.id],
    );
  }
  // Fig. 9: el móvil sigue despachado hasta que se registre «Disponible». La semilla deja varias atenciones abiertas
  // por móvil y en ese caso no se libera (D-68), así que cada atención recibe un móvil propio. Los ids 31250/31251
  // fijos chocaban contra la base acumulada (duplicate key movil_pkey) y un móvil residual «entregada» abierta
  // bloquearía la liberación (D-68): cada corrida toma ids y numeros nuevos del rango E2E, como el fixture K22-.
  for (const id of [atencionA, atencionB]) {
    await db.query(
      `WITH nuevo AS (
         INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
         SELECT n, 'K25-' || n, m.tipo_movil_id, m.base_id, 'despachado'
         FROM generate_series(31299, 31000, -1) n
         JOIN public.atencion_traslado a ON a.id = $1
         JOIN public.movil m ON m.id = a.movil_id
         WHERE NOT EXISTS (SELECT 1 FROM public.movil WHERE id = n OR numero = 'K25-' || n)
         ORDER BY n DESC LIMIT 1
         RETURNING id
       )
       UPDATE public.atencion_traslado SET movil_id = (SELECT id FROM nuevo) WHERE id = $1`,
      [id],
    );
  }
  await db.query("DELETE FROM public.control_signos WHERE atencion_id = $1", [atencionB]);
});

test.afterAll(async () => {
  if (db && atencionA && atencionB && tripulacion) {
    await db.query(
      "DELETE FROM public.tripulante_atencion WHERE atencion_id = ANY($1::uuid[]) AND usuario_id = $2",
      [[atencionA, atencionB], tripulacion.id],
    );
  }
  await db?.end();
});

test.beforeEach(async ({ page }) => {
  await iniciarSesion(page, tripulacion!.correo, tripulacion!.clave);
});

test("lista lo que falta, deshabilita el cierre y no tiene violaciones de axe (CU-23)", async ({ page }) => {
  let liberarConsulta!: () => void;
  const consultaLiberada = new Promise<void>((resolver) => { liberarConsulta = resolver; });
  const rutaResumen = `**/api/atenciones/${atencionA}/cierre`;
  await page.route(rutaResumen, async (route) => {
    await consultaLiberada;
    await route.continue();
  });
  const consultaIniciada = page.waitForRequest(rutaResumen);
  const regreso = page.getByRole("button", { name: "Registrar regreso" });
  try {
    await page.goto(`/pwa/atencion/${atencionA}`);
    await consultaIniciada;
    await expect(regreso).toBeDisabled();
    await expect(regreso).toHaveAccessibleDescription("Abriendo cola local…");
    await expect(page.getByTestId("fat-hitos").getByRole("status")).toHaveText("Abriendo cola local…");
  } finally {
    liberarConsulta();
  }
  await expect(regreso).toBeEnabled();
  await expect(page.getByRole("heading", { name: "Cierre de la atención" })).toBeVisible();

  const lista = resumen(page);
  await expect(lista.getByRole("listitem")).toHaveCount(11);
  for (const faltante of ["Hito de regreso", "Hito en base", "Hito disponible"]) {
    await expect(lista.getByRole("listitem").filter({ hasText: faltante })).toContainText("Falta");
  }
  await expect(lista.getByRole("listitem").filter({ hasText: "Registro del receptor" })).toContainText("Registrado");
  await expect(page.locator("#cierre-cerrar")).toBeDisabled();
  await expect(page.getByText("Faltan 3 registros para cerrar la atención.")).toBeVisible();
  await expectSinViolacionesAxe(page);
});

test("CU-23: completa el control de signos que falta y cierra la atención", async ({ page }) => {
  test.setTimeout(3 * 60_000);
  await page.goto(`/pwa/atencion/${atencionB}`);
  await expect(page.getByRole("heading", { name: "Cierre de la atención" })).toBeVisible();

  await encolarHito(page, "regreso", "Regreso", { conConexion: true });
  await encolarHito(page, "en base", "En base", { conConexion: true });
  await encolarHito(page, "disponible", "Disponible", { conConexion: true });
  const disponible = resumen(page).getByRole("listitem").filter({ hasText: "Hito disponible" });
  await expect(disponible).toContainText("Registrado");
  await expect(page.getByText(`Hito Disponible ${AVISO_SINCRONIZADO}`)).toBeVisible();

  const control = resumen(page).getByRole("listitem").filter({ hasText: "Al menos un control de signos" });
  await expect(control).toContainText("Falta");
  await expect(page.locator("#cierre-cerrar")).toBeDisabled();

  // Con el resumen retenido, lo que el servidor ya aceptó no puede volver a «Falta» ni bloquear el cierre.
  let liberarResumen = (): void => undefined;
  const resumenRetenido = new Promise<void>((resolver) => { liberarResumen = resolver; });
  await page.route(`**/api/atenciones/${atencionB}/cierre`, async (ruta) => {
    await resumenRetenido;
    await ruta.continue();
  });
  const pedidoResumen = page.waitForRequest(`**/api/atenciones/${atencionB}/cierre`);
  await page.locator("#control-glasgow").fill("15");
  await page.getByRole("button", { name: "Registrar control" }).click();
  await pedidoResumen;
  await expect(page.getByText("Control registrado. Enviado al servidor.")).toBeVisible();
  await expect(control).toContainText("Pendiente de sincronizar", { timeout: 1_000 });
  await expect(page.locator("#cierre-cerrar")).toBeEnabled({ timeout: 1_000 });
  liberarResumen();
  await expect(control).toContainText("Registrado");
  await expect(page.locator("#cierre-cerrar")).toBeEnabled();

  await page.locator("#cierre-cerrar").click();
  await expect(page.getByText("¿Desea cerrar la atención?")).toBeVisible();
  const recargaTrasCierre = page.waitForEvent("load", { timeout: PLAZO_SINCRONIZACION_MS });
  await page.locator("#cierre-confirmar-si").click();

  await expect
    .poll(async () => (await leerEstado(atencionB!))?.atencion, { timeout: PLAZO_SINCRONIZACION_MS })
    .toBe("cerrada");
  expect(await leerEstado(atencionB!)).toEqual({ atencion: "cerrada", solicitud: "cerrada", movil: "disponible" });
  await recargaTrasCierre;
  await expect(page.getByTestId("cierre-atencion").getByText("La atención está cerrada.")).toBeVisible();
  await expect(page.getByText("La entrega y el receptor ya están registrados.")).toBeVisible();
  await expect(page.locator("#entrega-enviar")).toHaveCount(0);
  await expect(page.locator("#control-glasgow")).toHaveCount(0);
  await expect(page.locator("#incidente-tipoIncidenteId")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrar control" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrar incidente" })).toHaveCount(0);
  await expect(
    page.getByText("La atención está cerrada. No se pueden registrar controles de signos."),
  ).toBeVisible();
  await expect(
    page.getByText("La atención está cerrada. No se pueden registrar incidentes en ruta."),
  ).toBeVisible();
});

test("RF-38: sin conexión el cierre queda en la cola y llega al reconectar", async ({ context, page }) => {
  test.setTimeout(3 * 60_000);
  await page.goto(`/pwa/atencion/${atencionA}`);
  await expect(page.getByRole("heading", { name: "Cierre de la atención" })).toBeVisible();

  await context.setOffline(true);
  await encolarHito(page, "regreso", "Regreso", { conConexion: false });
  await encolarHito(page, "en base", "En base", { conConexion: false });
  await encolarHito(page, "disponible", "Disponible", { conConexion: false });
  await expect(page.getByText("Todo está guardado. Puede cerrar la atención.")).toBeVisible();

  await page.locator("#cierre-cerrar").click();
  await page.locator("#cierre-confirmar-si").click();
  await expect(
    page.getByText("Cierre guardado en este dispositivo: pendiente de sincronizar."),
  ).toBeVisible();
  await expect(page.locator("#cierre-cerrar")).toBeDisabled();
  await expect(page.getByText("recepción confirmada", { exact: false })).toHaveCount(0);

  // Nada llegó al servidor mientras no había red.
  expect(await leerEstado(atencionA!)).toEqual({ atencion: "entregada", solicitud: "entregada", movil: "despachado" });

  await context.setOffline(false);
  await expect
    .poll(async () => (await leerEstado(atencionA!))?.atencion, { timeout: PLAZO_SINCRONIZACION_MS })
    .toBe("cerrada");
  expect(await leerEstado(atencionA!)).toEqual({ atencion: "cerrada", solicitud: "cerrada", movil: "disponible" });

  // 0 duplicados: un solo evento de cada tipo.
  expect(await contarEventos(atencionA!, "cerrar_atencion")).toBe(1);
  expect(await contarEventos(atencionA!, "liberar_movil")).toBe(1);
  await expect(page.getByTestId("cierre-atencion").getByText("La atención está cerrada.")).toBeVisible();
});
