import { mkdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { iniciarSesion } from "./_sesion";

const ATENCION_ID = "db2d60c1-a279-4953-8f5d-935d95460ad9";
const CORREO_TRIPULACION = "tripulacion-fat.e2e@kintumed.local";
const CLAVE_TRIPULACION = "Fat-e2e-synthetic-account-2026";
const DIRECTORIO_EVIDENCIA = "odd/evidence/kin-015";

let db: pg.Client;

const contarRegistrosOperativos = async (): Promise<number[]> => {
  const { rows } = await db.query<{ total: number }>(
    `SELECT (
       (SELECT count(*) FROM public.hito_atencion WHERE atencion_id = $1) +
       (SELECT count(*) FROM public.documento_atencion WHERE atencion_id = $1) +
       (SELECT count(*) FROM public.preparacion_atencion WHERE atencion_id = $1)
     )::int AS total`,
    [ATENCION_ID],
  );
  return [rows[0]?.total ?? 0];
};

const capturarRutasPOST = (page: Page): string[] => {
  const rutas: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") rutas.push(new URL(request.url()).pathname);
  });
  return rutas;
};

const abrirLista = async (page: Page): Promise<void> => {
  await page.goto("/pwa/atenciones");
  await expect(page.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();
};

const abrirFAT = async (page: Page): Promise<void> => {
  await page.goto(`/pwa/atenciones/${ATENCION_ID}`);
  await expect(page.getByRole("heading", { name: "FAT N.º 7072" })).toBeVisible();
};

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  mkdirSync(DIRECTORIO_EVIDENCIA, { recursive: true });

  const existente = await db.query<{ id: string }>("SELECT id FROM auth.users WHERE email = $1", [CORREO_TRIPULACION]);
  let tripulanteId = existente.rows[0]?.id;
  if (!tripulanteId) {
    const respuesta = await fetch(`${process.env.PUBLIC_SUPABASE_URL}/auth/v1/admin/users`, {
      method: "POST",
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email: CORREO_TRIPULACION, password: CLAVE_TRIPULACION, email_confirm: true }),
    });
    if (!respuesta.ok) throw new Error("No se pudo preparar la cuenta sintética de tripulación.");
    tripulanteId = ((await respuesta.json()) as { id: string }).id;
  }
  if (!tripulanteId) throw new Error("No se encontró la cuenta sintética de tripulación.");
  await db.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, base_id, activo, creado_en)
     VALUES ($1, (SELECT id FROM public.rol WHERE codigo = 'tripulacion'),
             'Tripulación sintética E2E FAT', 'Tripulación',
             (SELECT id FROM public.base ORDER BY id LIMIT 1), TRUE, now())
     ON CONFLICT (id) DO NOTHING`,
    [tripulanteId],
  );

  await db.query(
    `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
     VALUES ($1, $2, 'tango')
     ON CONFLICT (atencion_id, usuario_id) DO NOTHING`,
    [ATENCION_ID, tripulanteId],
  );
});

test.afterAll(async () => {
  await db.end();
});

test("CP-05: abre una FAT asignada sin escribir y mantiene intactos los registros", async ({ page }) => {
  const rutasPOST = capturarRutasPOST(page);
  const registrosAntes = await contarRegistrosOperativos();

  await page.setViewportSize({ width: 360, height: 800 });
  await iniciarSesion(page, CORREO_TRIPULACION, CLAVE_TRIPULACION);
  await abrirLista(page);
  const enlaceFat = page.locator(`a[href="/pwa/atenciones/${ATENCION_ID}"]`);
  await expect(enlaceFat).toBeVisible();
  await expect(enlaceFat).toContainText("Origen");
  await expect(enlaceFat).toContainText("Destino");
  await expectSinViolacionesAxe(page);
  await page.screenshot({ path: join(DIRECTORIO_EVIDENCIA, "fat-lista-360.png"), fullPage: true });

  await enlaceFat.click();
  await expect(page.getByRole("region", { name: "Datos de la atención" })).toBeVisible();
  await expect(page.getByText("Requerimientos de la solicitud")).toBeVisible();
  await expect(page.getByText("Camilla", { exact: true })).toBeVisible();
  await expect(page.getByText("Sentado", { exact: true })).toBeVisible();
  await expect(page.getByText("Tipo de móvil", { exact: true })).toBeVisible();
  for (const etiqueta of ["Origen", "Destino", "Tipo de móvil"]) {
    const valor = page.locator("dt").filter({ hasText: etiqueta }).locator("xpath=following-sibling::dd");
    await expect(valor).not.toBeEmpty();
  }
  await expect(page.getByRole("textbox")).toHaveCount(0);

  const hitos = [
    "Despacho",
    "Salida",
    "Recepción",
    "Transporte",
    "Llegada",
    "Entrega",
    "Regreso",
    "En base",
    "Disponible",
  ];
  const botonHito = (etiqueta: string) => page.getByRole("button", { name: new RegExp(`Registrar ${etiqueta}$`, "i") });
  for (const etiqueta of hitos) await expect(botonHito(etiqueta)).toBeVisible();
  await expect(botonHito("Salida")).toBeEnabled();
  for (const etiqueta of hitos.filter((item) => item !== "Salida")) {
    const boton = botonHito(etiqueta);
    await expect(boton).toBeDisabled();
    await expect(boton).toHaveAttribute("aria-describedby");
  }
  const listaDocumentos = page.getByRole("list", { name: "Documentos de salida" });
  const listaPreparaciones = page.getByRole("list", { name: "Aseo y seguridad" });
  await expect(listaDocumentos.getByRole("checkbox")).toHaveCount(16);
  await expect(listaPreparaciones.getByRole("checkbox")).toHaveCount(11);
  await expectSinViolacionesAxe(page);
  await page.screenshot({ path: join(DIRECTORIO_EVIDENCIA, "fat-detalle-360.png"), fullPage: true });

  await page.setViewportSize({ width: 1280, height: 900 });
  await abrirLista(page);
  await page.screenshot({ path: join(DIRECTORIO_EVIDENCIA, "fat-lista-desktop.png"), fullPage: true });
  await abrirFAT(page);
  await page.screenshot({ path: join(DIRECTORIO_EVIDENCIA, "fat-detalle-desktop.png"), fullPage: true });

  expect(rutasPOST).toEqual(["/api/auth/login"]);
  await expect.poll(contarRegistrosOperativos).toEqual(registrosAntes);
});
