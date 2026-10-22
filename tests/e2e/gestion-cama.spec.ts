import { randomInt } from "node:crypto";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion } from "./_sesion";
import { expectSinViolacionesAxe } from "./_accesibilidad";

// CP-03 (E2E) y suspensión por cupo (D-48). Datos sintéticos: el gestor y los pacientes son de prueba.
const CORREO_GESTOR = "gestor-cama.e2e@kintumed.local";
const SERVICIO_DESTINO = "Medicina interna, sala 3, cama 12";
const CAPTURAS = join(tmpdir(), "kintumed-e2e-capturas");

let db: pg.Client;
let gestorId = "";
let clave = "";
const creadas: string[] = [];
const pacientesCreados: string[] = [];

const consultar = async <T extends pg.QueryResultRow>(sql: string, valores: unknown[] = []): Promise<T[]> =>
  (await db.query<T>(sql, valores)).rows;

const crearSolicitudEnCama = async (): Promise<string> => {
  const [paciente] = await consultar<{ id: string }>(
    `INSERT INTO public.paciente (codigo_sintetico, es_sintetico, prevision, edad)
     VALUES ($1, TRUE, 'sintética', 40) RETURNING id`,
    [`PAC-${randomInt(100_000, 999_999)}`],
  );
  const [solicitud] = await consultar<{ id: string }>(
    `INSERT INTO public.solicitud_traslado
       (recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
        destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
     VALUES (now(),
             (SELECT id FROM public.via_ingreso ORDER BY id LIMIT 1),
             $1, 4,
             (SELECT id FROM public.servicio ORDER BY id LIMIT 1),
             $2,
             (SELECT id FROM public.recinto ORDER BY id LIMIT 1),
             (SELECT id FROM public.tipo_movil ORDER BY id LIMIT 1),
             'en_gestion_cama', now())
     RETURNING id`,
    [gestorId, paciente?.id],
  );
  const id = solicitud?.id ?? "";
  creadas.push(id);
  pacientesCreados.push(paciente?.id ?? "");
  return id;
};

// Las islas Preact se hidratan después de cargar la página; interactuar antes pierde la selección.
const abrirDetalle = async (page: Page, solicitud: string): Promise<void> => {
  await page.goto(`/consola/cama/${solicitud}`);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
};

const registrarIntento = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Registrar intento" }).click();
};

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  mkdirSync(CAPTURAS, { recursive: true });

  const gestor = await asegurarUsuarioSintetico(db, {
    correo: CORREO_GESTOR,
    rol: "gestor_cama",
    nombre: "Gestor sintético E2E",
    cargo: "Gestión de cama",
  });
  gestorId = gestor.id;
  clave = gestor.clave;
});

test.afterEach(async () => {
  for (const id of creadas.splice(0)) {
    await db.query("DELETE FROM public.intento_cama WHERE solicitud_id = $1", [id]);
    await db.query("DELETE FROM public.solicitud_traslado WHERE id = $1", [id]);
  }
  for (const id of pacientesCreados.splice(0)) {
    await db.query("DELETE FROM public.paciente WHERE id = $1", [id]);
  }
});

test.afterAll(async () => {
  await db.end();
});

test("CP-03: dos intentos sin cama y uno aceptado programan la solicitud en el recinto aceptante", async ({ page }) => {
  const solicitud = await crearSolicitudEnCama();
  await page.setViewportSize({ width: 360, height: 800 });
  await iniciarSesion(page, CORREO_GESTOR, clave);
  await page.goto("/consola/cama");
  await expectSinViolacionesAxe(page);
  await abrirDetalle(page, solicitud);
  const progreso = page.getByRole("list", { name: "Progreso del traslado" });
  await expect(progreso.locator('[aria-current="step"]')).toContainText("En gestión de cama");
  await expect(page.getByText("2 de 7")).toBeVisible();
  await expect(progreso.getByRole("progressbar")).toHaveCount(0);
  await expect(progreso.locator('[data-conector="completo"]')).toHaveCount(1);
  await expect(progreso.locator('[data-conector="pendiente"]')).toHaveCount(5);
  await expectSinViolacionesAxe(page);
  await page.screenshot({ path: `${CAPTURAS}/detalle-360-inicial.png`, fullPage: true });

  await page.getByLabel("Recinto").selectOption({ index: 1 });
  await page.getByLabel("Rechazada").check();
  await page.getByLabel("Cargo del receptor").fill("Coordinadora de camas");
  await registrarIntento(page);
  await expect(page.getByText("Resultado: Rechazada")).toBeVisible();

  await page.getByLabel("Recinto").selectOption({ index: 1 });
  await page.getByLabel("Sin respuesta").check();
  await registrarIntento(page);
  await expect(page.getByText("Resultado: Sin respuesta")).toBeVisible();

  await page.getByLabel("Recinto").selectOption({ index: 1 });
  const recintoAceptante = Number(await page.getByLabel("Recinto").inputValue());
  await page.getByLabel("Aceptada").check();
  await page.getByLabel("Cargo del receptor").fill("Jefa de turno");
  await page.getByLabel("Servicio, sala y cama en destino").fill(SERVICIO_DESTINO);
  await registrarIntento(page);

  await expect(page.getByText("Estado: Programada")).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrar intento" })).toHaveCount(0);
  await expect(page.locator("li", { hasText: "Resultado:" })).toHaveCount(3);
  await expect(page.locator("body")).not.toContainText("en_gestion_cama");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: `${CAPTURAS}/detalle-1280-programada.png`, fullPage: true });

  const [solicitudBd] = await consultar<{ estado: string; destino_final_id: number; servicio: string }>(
    `SELECT estado, destino_final_id, servicio_sala_cama_destino AS servicio
     FROM public.solicitud_traslado WHERE id = $1`,
    [solicitud],
  );
  expect(solicitudBd).toEqual({ estado: "programada", destino_final_id: recintoAceptante, servicio: SERVICIO_DESTINO });
  const intentos = await consultar<{ resultado: string }>(
    "SELECT resultado FROM public.intento_cama WHERE solicitud_id = $1 ORDER BY consultado_en",
    [solicitud],
  );
  expect(intentos.map((intento) => intento.resultado)).toEqual(["rechazada", "sin_respuesta", "aceptada"]);
});

test("suspende por cupo tras un intento y deja la solicitud sin acciones de cama (D-48)", async ({ page }) => {
  const solicitud = await crearSolicitudEnCama();
  await iniciarSesion(page, CORREO_GESTOR, clave);
  await abrirDetalle(page, solicitud);

  await page.getByLabel("Recinto").selectOption({ index: 1 });
  await page.getByLabel("Rechazada").check();
  await page.getByLabel("Cargo del receptor").fill("Coordinadora de camas");
  await registrarIntento(page);
  await expect(page.getByText("Resultado: Rechazada")).toBeVisible();

  await page.getByRole("button", { name: "Suspender por cupo" }).click();
  await expect(page.getByText("Se suspende la solicitud con motivo cupo")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar suspensión" }).click();

  await expect(page.getByText("Estado: Suspendida")).toBeVisible();
  await expect(page.getByRole("button", { name: "Suspender por cupo" })).toHaveCount(0);

  const [solicitudBd] = await consultar<{ estado: string; motivo: string }>(
    `SELECT s.estado, m.nombre AS motivo
     FROM public.solicitud_traslado AS s
     JOIN public.motivo_suspension AS m ON m.id = s.motivo_suspension_id
     WHERE s.id = $1`,
    [solicitud],
  );
  expect(solicitudBd).toEqual({ estado: "suspendida", motivo: "cupo" });
  const [evento] = await consultar<{ datos: Record<string, unknown> }>(
    "SELECT datos FROM public.evento WHERE agregado_id = $1 AND tipo = 'suspender'",
    [solicitud],
  );
  expect(evento?.datos).toMatchObject({ motivo: "cupo" });
});

test("el envío inválido enfoca un resumen con enlaces a los campos y errores anunciables", async ({ page }) => {
  const solicitud = await crearSolicitudEnCama();
  await iniciarSesion(page, CORREO_GESTOR, clave);
  await abrirDetalle(page, solicitud);

  await registrarIntento(page);

  const resumen = page.getByRole("alert").filter({ has: page.getByRole("heading", { name: "Revise los datos ingresados" }) });
  await expect(resumen).toBeVisible();
  await expect(resumen).toBeFocused();
  await expect(resumen).toHaveAttribute("data-entrar", "true");
  await expect.poll(() => resumen.evaluate((elemento) =>
    elemento.getAnimations().some((animacion) => animacion.playState === "running"),
  )).toBe(true);
  await expect(resumen.getByRole("link", { name: "Recinto" })).toHaveAttribute("href", "#recintoId");
  await expect(resumen.getByRole("link", { name: "Resultado" })).toHaveAttribute("href", "#resultado");
  await expect(page.locator("#recintoId-error")).toHaveAttribute("role", "alert");
  await expect(page.locator("#resultado-error")).toHaveAttribute("role", "alert");
  await expect(page.getByLabel("Recinto")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("radio", { name: "Rechazada" })).toHaveAttribute("aria-invalid", "true");
});
