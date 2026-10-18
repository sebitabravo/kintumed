import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";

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

const admin = (metodo: string, ruta: string, cuerpo: unknown) =>
  fetch(`${process.env.PUBLIC_SUPABASE_URL}${ruta}`, {
    method: metodo,
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(cuerpo),
  });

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

const iniciarSesion = async (page: Page): Promise<void> => {
  await page.goto("/login");
  await page.locator("#email").fill(CORREO_GESTOR);
  await page.locator("#password").fill(clave);
  await page.getByTestId("login-submit-button").click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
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

  clave = `${randomUUID()}-Aa1`;
  const existente = await consultar<{ id: string }>("SELECT id FROM auth.users WHERE email = $1", [CORREO_GESTOR]);
  if (existente[0]) {
    gestorId = existente[0].id;
    await admin("PUT", `/auth/v1/admin/users/${gestorId}`, { password: clave });
  } else {
    const respuesta = await admin("POST", "/auth/v1/admin/users", {
      email: CORREO_GESTOR,
      password: clave,
      email_confirm: true,
    });
    gestorId = ((await respuesta.json()) as { id: string }).id;
  }
  // El trigger usuario_sincronizar_rol_jwt copia el rol a app_metadata: el JWT del login lo trae.
  await db.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
     VALUES ($1, (SELECT id FROM public.rol WHERE codigo = 'gestor_cama'), 'Gestor sintético E2E',
             'Gestión de cama', (SELECT id FROM public.base ORDER BY id LIMIT 1), TRUE, now())
     ON CONFLICT (id) DO UPDATE SET rol_id = EXCLUDED.rol_id, activo = TRUE`,
    [gestorId],
  );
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
  await iniciarSesion(page);
  await abrirDetalle(page, solicitud);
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
  await iniciarSesion(page);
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
