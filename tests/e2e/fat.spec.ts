import { mkdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { iniciarSesion } from "./_sesion";

const TRIPULACION_ID = "0208b793-90a0-47d1-a566-73f49fc19028";
const DIRECTORIO_EVIDENCIA = "odd/evidence/kin-015";

let db: pg.Client;
let correoTripulacion = "";
let claveTripulacion = "";
let atencion: { id: string; numero_fat: number; estado: string };
let requerimientos: string[] = [];
let registrados: { codigo: string; orden: number }[] = [];

const contarRegistrosOperativos = async (): Promise<number[]> => {
  const { rows } = await db.query<{ total: number }>(
    `SELECT (
       (SELECT count(*) FROM public.hito_atencion WHERE atencion_id = $1) +
       (SELECT count(*) FROM public.documento_atencion WHERE atencion_id = $1) +
       (SELECT count(*) FROM public.preparacion_atencion WHERE atencion_id = $1)
     )::int AS total`,
    [atencion.id],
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
  await page.goto(`/pwa/atenciones/${atencion.id}`);
  await expect(page.getByRole("heading", { name: `FAT N.º ${atencion.numero_fat}` })).toBeVisible();
};

test.beforeAll(async () => {
  claveTripulacion = process.env.E2E_TRIPULACION_CLAVE ?? "";
  db = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    options: "-c default_transaction_read_only=on",
  });
  await db.connect();
  mkdirSync(DIRECTORIO_EVIDENCIA, { recursive: true });

  const cuenta = await db.query<{ email: string | null }>(
    "SELECT email FROM auth.users WHERE id = $1",
    [TRIPULACION_ID],
  );
  correoTripulacion = cuenta.rows[0]?.email ?? "";
  if (!correoTripulacion) {
    throw new Error(
      "Falta la cuenta Auth de tripulación seed (0208b793-90a0-47d1-a566-73f49fc19028). " +
      "El dueño debe provisionarla según docs/configuracion-supabase.md.",
    );
  }
  const asignada = await db.query<{ id: string; numero_fat: number; estado: string }>(
    `SELECT a.id, a.numero_fat, a.estado
     FROM public.atencion_traslado a
     JOIN public.tripulante_atencion t ON t.atencion_id = a.id
     WHERE t.usuario_id = $1 ORDER BY a.numero_fat, a.id LIMIT 1`,
    [TRIPULACION_ID],
  );
  const primera = asignada.rows[0];
  if (!primera) throw new Error("La tripulación seed no tiene atenciones asignadas; revise la semilla local.");
  atencion = primera;
  const requisitos = await db.query<{ nombre: string }>(
    `SELECT r.nombre FROM public.solicitud_requerimiento sr
     JOIN public.requerimiento r ON r.id = sr.requerimiento_id
     JOIN public.atencion_traslado a ON a.solicitud_id = sr.solicitud_id
     WHERE a.id = $1 ORDER BY r.id`,
    [atencion.id],
  );
  requerimientos = requisitos.rows.map(({ nombre }) => nombre);
  const hitos = await db.query<{ codigo: string; orden: number }>(
    `SELECT t.codigo, t.orden FROM public.hito_atencion h
     JOIN public.tipo_hito t ON t.id = h.tipo_hito_id WHERE h.atencion_id = $1`,
    [atencion.id],
  );
  registrados = hitos.rows;
});

test.afterAll(async () => {
  await db?.end();
});

// CP-05 es de solo lectura: la contraseña la define el dueño con entrada oculta (docs/configuracion-supabase.md,
// «Cuenta E2E de tripulación (local)»); el test no provisiona ni la reinventa. Sin la variable, saltar con el
// mensaje explícito en vez de fallar como defecto.
test.skip(
  !process.env.E2E_TRIPULACION_CLAVE?.trim(),
  "Falta E2E_TRIPULACION_CLAVE: la define el dueño con entrada oculta según docs/configuracion-supabase.md " +
    "(sección «Cuenta E2E de tripulación (local)»); expórtela en la sesión sin guardarla en el repositorio.",
);

test("CP-05: abre una FAT asignada sin escribir y mantiene intactos los registros", async ({ page }) => {
  const rutasPOST = capturarRutasPOST(page);
  const registrosAntes = await contarRegistrosOperativos();

  await page.setViewportSize({ width: 360, height: 800 });
  await iniciarSesion(page, correoTripulacion, claveTripulacion);
  await abrirLista(page);
  const enlaceFat = page.locator(`a[href="/pwa/atenciones/${atencion.id}"]`);
  // La lista abre en «Activas» y la FAT de la semilla puede estar cerrada.
  await page.getByRole("button", { name: /^Todas \(/ }).click();
  await expect(enlaceFat).toBeVisible();
  await expect(enlaceFat).toContainText("Origen");
  await expect(enlaceFat).toContainText("Destino");
  await expectSinViolacionesAxe(page);
  await page.screenshot({ path: join(DIRECTORIO_EVIDENCIA, "fat-lista-360.png"), fullPage: true });

  await enlaceFat.click();
  await expect(page.getByRole("region", { name: "Datos de la atención" })).toBeVisible();
  await expect(page.getByText("Requerimientos de la solicitud")).toBeVisible();
  for (const nombre of requerimientos) {
    await expect(page.getByText(nombre, { exact: true })).toBeVisible();
  }
  await expect(page.getByText("Tipo de móvil", { exact: true })).toBeVisible();
  for (const etiqueta of ["Origen", "Destino", "Tipo de móvil"]) {
    const valor = page.locator("dt").filter({ hasText: etiqueta }).locator("xpath=following-sibling::dd");
    await expect(valor).not.toBeEmpty();
  }
  await expect(page.getByRole("textbox")).toHaveCount(0);

  const hitos = [
    ["despacho", "Despacho"], ["salida", "Salida"], ["recepcion", "Recepción"],
    ["transporte", "Transporte"], ["llegada", "Llegada"], ["entrega", "Entrega"],
    ["regreso", "Regreso"], ["en_base", "En base"], ["disponible", "Disponible"],
  ];
  const codigos = hitos.map(([codigo]) => codigo);
  const visibles = registrados.filter(({ codigo }) => codigos.includes(codigo));
  const ultimoOrden = visibles.reduce((mayor, { orden }) => Math.max(mayor, orden), 0);
  for (const [indice, [codigo, etiqueta]] of hitos.entries()) {
    const boton = page.getByRole("button", { name: new RegExp(`Registrar ${etiqueta}$`, "i") });
    const fila = page.locator("li").filter({ has: page.getByRole("heading", { name: etiqueta, exact: true }) });
    if (visibles.some((hito) => hito.codigo === codigo)) {
      await expect(boton).toHaveCount(0);
      await expect(fila.getByText("Hito registrado el")).toBeVisible();
      continue;
    }
    await expect(boton).toBeVisible();
    await expect(boton).toHaveAttribute("aria-describedby");
    const habilitado = atencion.estado !== "cerrada" && indice + 1 === ultimoOrden + 1;
    if (habilitado) await expect(boton).toBeEnabled();
    else await expect(boton).toBeDisabled();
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

test("marca varios documentos seguidos sin esperar a que el servidor responda", async ({ page }) => {
  const { rows } = await db.query<{ id: string }>(
    `SELECT a.id FROM public.atencion_traslado a
     JOIN public.tripulante_atencion t ON t.atencion_id = a.id
     WHERE t.usuario_id = $1 AND a.estado = 'despachada' ORDER BY a.numero_fat LIMIT 1`,
    [TRIPULACION_ID],
  );
  const abierta = rows[0];
  if (!abierta) throw new Error("La tripulación seed no tiene una atención despachada; revise la semilla local.");
  const enviados: unknown[] = [];
  let liberar = (): void => undefined;
  const espera = new Promise<void>((resolver) => { liberar = resolver; });
  // La respuesta es simulada: la base no recibe marcas y la semilla queda intacta.
  await page.route("**/api/atenciones/*/checklist", async (ruta) => {
    enviados.push(ruta.request().postDataJSON());
    await espera;
    await ruta.fulfill({ json: { ok: true } });
  });

  await page.setViewportSize({ width: 384, height: 770 });
  await iniciarSesion(page, correoTripulacion, claveTripulacion);
  await page.goto(`/pwa/atenciones/${abierta.id}`);
  const lista = page.getByRole("list", { name: "Documentos de salida" });
  const casillas = lista.getByRole("checkbox", { checked: false });
  const nombres = await casillas.evaluateAll((nodos) =>
    nodos.slice(0, 3).map((nodo) => nodo.getAttribute("aria-label")!.replace(/^Marcar /, "")));
  expect(nombres).toHaveLength(3);

  for (const nombre of nombres) {
    await lista.getByRole("checkbox", { name: `Marcar ${nombre}`, exact: true }).click();
    await expect(lista.getByRole("checkbox", { name: `Desmarcar ${nombre}`, exact: true })).toBeChecked();
  }
  expect(enviados).toHaveLength(3);
  await expect(page.getByText(/marcados · Guardando…/)).toBeVisible();

  liberar();
  await expect(page.getByText(/marcados · Guardado$/)).toBeVisible();
});
