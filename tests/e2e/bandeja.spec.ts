// Bandeja en tiempo real (KIN-011, CU-08, KPI-S3). Datos sintéticos: cada solicitud lleva
// una marca propia y una fecha futura aislada para no depender del tamaño de la semilla.
import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion } from "./_sesion";

const CORREO_OPERADORA = "operadora.bandeja.e2e@kintumed.local";
const CAPTURAS = join(tmpdir(), "kintumed-e2e-capturas");
const DIRECTORIO_EVIDENCIA = process.env.KIN011_E2E_EVIDENCE_DIR ?? CAPTURAS;
const FECHA_BANDEJA = "2099-12-31";
const RECIBIDA_EN = `${FECHA_BANDEJA}T12:00:00.000Z`;
const CONSULTA_BANDEJA = `/consola/solicitudes?desde=${FECHA_BANDEJA}&hasta=${FECHA_BANDEJA}`;
const MARCA_BASE = "E2E KIN-011";
const MARCA = `${MARCA_BASE} ${randomUUID()}`;

let db: pg.Client;
let operadoraId = "";
let clave = "";
let correoEfectivo = CORREO_OPERADORA;
let claveId = 0;
const solicitudes: string[] = [];
const pacientes: string[] = [];

const consultar = async <T extends pg.QueryResultRow>(
  sql: string,
  valores: unknown[] = [],
): Promise<T[]> => (await db.query<T>(sql, valores)).rows;

const crearPaciente = async (codigo = `PAC-9${randomInt(10_000, 99_999)}`): Promise<string> => {
  const [paciente] = await consultar<{ id: string }>(
    `INSERT INTO public.paciente (codigo_sintetico, es_sintetico, prevision, edad)
     VALUES ($1, TRUE, 'sintética', 40) RETURNING id`,
    [codigo],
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
  mkdirSync(DIRECTORIO_EVIDENCIA, { recursive: true });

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
  correoEfectivo = operadora.correo;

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
  await iniciarSesion(page, correoEfectivo, clave);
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

test("los filtros avanzados se abren debajo sin mover los campos básicos", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page, "/consola/solicitudes");

  const formulario = page.getByRole("form", { name: "Filtros de la bandeja" });
  const resumen = formulario.locator("summary");
  const basicos = formulario.getByRole("searchbox").or(formulario.getByLabel(/^(Estado|Clave)$/));
  // Coordenadas del documento: abrir el resumen puede hacer scroll si el panel de primeros pasos (D-125) deja
  // los filtros bajo el pliegue, y eso no es mover los campos.
  const posiciones = () => basicos.evaluateAll((campos) => campos.map((campo) => {
    const { top, bottom } = campo.getBoundingClientRect();
    return { top: top + window.scrollY, bottom: bottom + window.scrollY };
  }));

  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const cerrado = await posiciones();
    await resumen.click();
    await expect(formulario.getByLabel("Propietario")).toBeVisible();
    expect(await posiciones(), `campos básicos a ${width} px`).toEqual(cerrado);
    const limiteBasicos = Math.max(...cerrado.map(({ bottom }) => bottom));
    expect(await resumen.evaluate((nodo) => nodo.getBoundingClientRect().y + window.scrollY))
      .toBeGreaterThanOrEqual(limiteBasicos);
    expect(await formulario.evaluate((form) => form.scrollWidth)).toBeLessThanOrEqual(
      (await formulario.boundingBox())?.width ?? 0,
    );
    await resumen.press("Enter");
    await expect(formulario.getByLabel("Propietario")).toBeHidden();
  }
});

test("deja corregir un rango invertido sin volver a ingresar los filtros", async ({ page }) => {
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page, "/consola/solicitudes");
  await page.getByLabel("Estado", { exact: true }).selectOption("suspendida");
  await page.locator("form summary").click();
  await page.getByLabel("Tipo de móvil requerido").selectOption("ATS");
  const desde = page.getByLabel("Recibida desde");
  const hasta = page.getByLabel("Recibida hasta");
  await desde.fill("2099-12-31");
  await hasta.fill("2099-12-30");
  await page.getByRole("button", { name: "Filtrar", exact: true }).click();

  const error = page.getByRole("link", { name: "La fecha hasta debe ser igual o posterior a la fecha desde." });
  await expect(error).toBeVisible();
  await expect(desde).toHaveValue("2099-12-31");
  await expect(hasta).toHaveValue("2099-12-30");
  await expect(page.getByLabel("Estado", { exact: true })).toHaveValue("suspendida");
  await expect(page.getByLabel("Tipo de móvil requerido")).toHaveValue("ATS");
  await error.click();
  await expect(hasta).toBeFocused();
  await hasta.fill("2099-12-31");
  await page.getByRole("button", { name: "Filtrar", exact: true }).click();
  await expect(page.getByRole("region", { name: "Solicitudes", exact: true })).toBeVisible();
  await expect(error).toHaveCount(0);
});

test("pagina de a 20 y muestra tarjetas sin scroll horizontal a 320 px", async ({ page }) => {
  const pacienteId = await crearPaciente();
  for (let indice = 0; indice < 21; indice += 1) {
    await crearSolicitud("registrada", pacienteId);
  }

  await page.setViewportSize({ width: 320, height: 800 });
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page);

  const visibles = page.locator('[data-testid^="bandeja-fila-"]:visible');
  const idsVisibles = async (): Promise<string[]> =>
    visibles.evaluateAll((filas) =>
      filas.map((fila) => fila.getAttribute("data-testid")?.replace("bandeja-fila-", "") ?? ""),
    );

  await expect(visibles).toHaveCount(20);
  await expect(page.getByText("Página 1 de 2")).toBeVisible();
  const claveTarjeta = visibles.first().locator("dd").nth(1).locator("span").first();
  await expect(claveTarjeta).toHaveCSS("white-space", "normal");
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
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page);

  await expect(page.locator('[data-testid^="bandeja-fila-"]:visible')).toHaveCount(1);
  await expect(page.locator("table")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator("table")).toBeVisible();
  await expect(page.locator('[data-testid^="bandeja-fila-"]:visible')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("muestra clave y recinto compactos en desktop y tablet", async ({ page }) => {
  const { id } = await crearSolicitud();
  await page.setViewportSize({ width: 1280, height: 800 });
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page);

  const filaDesktop = page.locator(`[data-testid="bandeja-fila-${id}"]:visible`);
  await expect(filaDesktop).toBeVisible();
  const trasladoDesktop = filaDesktop.locator("td").nth(1);
  const claveDesktop = trasladoDesktop.locator("span").nth(0);
  const recintoDesktop = trasladoDesktop.locator("span").nth(1);
  await expect(claveDesktop).toHaveCSS("white-space", "nowrap");
  await expect(recintoDesktop).toHaveClass(/(?:^|\s)text-caption(?:\s|$)/);
  await expect(recintoDesktop).toHaveClass(/(?:^|\s)text-muted(?:\s|$)/);
  const anchoMaximoDesktop = await trasladoDesktop.locator("div").evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).maxWidth),
  );
  expect(anchoMaximoDesktop).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({
    path: join(DIRECTORIO_EVIDENCIA, "traslado-denso-1280.png"),
    fullPage: false,
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  for (const accion of await filaDesktop.getByRole("link").all()) {
    expect((await accion.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }

  await page.setViewportSize({ width: 1024, height: 800 });
  const filaTablet = page.locator(`[data-testid="bandeja-fila-${id}"]:visible`);
  await expect(page.locator("table")).toBeHidden();
  await expect(filaTablet).toBeVisible();
  const trasladoTablet = filaTablet.locator("dd").nth(1);
  const claveTablet = trasladoTablet.locator("span").nth(0);
  const recintoTablet = trasladoTablet.locator("span").nth(1);
  await expect(claveTablet).toHaveCSS("white-space", "normal");
  await expect(recintoTablet).toHaveClass(/(?:^|\s)text-caption(?:\s|$)/);
  await expect(recintoTablet).toHaveClass(/(?:^|\s)text-muted(?:\s|$)/);
  const anchoMaximoTablet = await trasladoTablet.locator("div").evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).maxWidth),
  );
  expect(anchoMaximoTablet).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({
    path: join(DIRECTORIO_EVIDENCIA, "traslado-denso-1024.png"),
    fullPage: false,
  });
});

test("KPI-S3: un INSERT SQL nuevo se anuncia en la bandeja en 5 s", async ({ page }) => {
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page);

  await expect(page.getByTestId("bandeja-estado-vivo")).toHaveText("Actualización en vivo activa.", {
    timeout: 15_000,
  });

  const inicioInsercion = await page.evaluate(() => performance.now());
  const { id } = await crearSolicitud();
  const fila = page.locator(`[data-testid="bandeja-fila-${id}"]:visible`);
  await expect(fila).toBeVisible({ timeout: 5000 });
  const tiempoInsercionMs = await page.evaluate(
    (inicio) => performance.now() - inicio,
    inicioInsercion,
  );
  expect(tiempoInsercionMs).toBeLessThanOrEqual(5000);
  await expect(page.getByTestId("bandeja-resumen-cambios")).toHaveText(
    "1 solicitudes nuevas o cambiadas",
    { timeout: 5000 },
  );
  await expect(fila).toContainText("Registrada");
  await page.screenshot({
    path: join(DIRECTORIO_EVIDENCIA, "bandeja-region-viva.png"),
    fullPage: true,
  });
});

test("T6: captura bandeja poblada y comprueba desbordamiento en varios anchos", async ({ page }) => {
  const { id } = await crearSolicitud();
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page);
  await expect(page.getByTestId("bandeja-estado-vivo")).toHaveText("Actualización en vivo activa.", {
    timeout: 15_000,
  });
  await expect(page.locator(`[data-testid="bandeja-fila-${id}"]:visible`)).toBeVisible();

  const viewports = [
    { width: 1280, height: 800, captura: true },
    { width: 1024, height: 800, captura: true },
    { width: 640, height: 800, captura: false },
    { width: 390, height: 844, captura: true },
    { width: 320, height: 800, captura: true },
  ];
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const dimensiones = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    console.info(
      `[T6 viewport] ${viewport.width}x${viewport.height}: ` +
        `innerWidth=${dimensiones.innerWidth}, scrollWidth=${dimensiones.scrollWidth}`,
    );
    expect(dimensiones.scrollWidth).toBeLessThanOrEqual(dimensiones.innerWidth);
    if (viewport.captura) {
      await page.screenshot({
        path: join(DIRECTORIO_EVIDENCIA, `bandeja-poblada-${viewport.width}.png`),
      });
    }
  }
});

test("preserva salaCamaOrigen al pasar al siguiente control", async ({ page }) => {
  await iniciarSesion(page, correoEfectivo, clave);
  await page.goto("/consola/solicitudes/nueva");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);

  await page.getByLabel(/Código sintético del paciente/).pressSequentially("PAC-9090");
  await page.getByLabel("Clave de traslado").selectOption("6");
  await page.getByLabel("Vía de ingreso").selectOption({ index: 1 });
  await page.getByLabel("Servicio de origen").selectOption({ index: 1 });

  const sala = page.getByLabel("Sala o cama de origen (opcional)");
  const destino = page.getByLabel("Recinto de destino");
  const valor = "Sala sintética A";
  await sala.pressSequentially(valor);
  await sala.press("Tab");

  await expect(destino).toBeFocused();
  await expect(sala).toHaveValue(valor);
});

test("preserva observaciones al pasar a Registrar solicitud", async ({ page }) => {
  await iniciarSesion(page, correoEfectivo, clave);
  await page.goto("/consola/solicitudes/nueva");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);

  await page.getByLabel(/Código sintético del paciente/).pressSequentially("PAC-9091");
  await page.getByLabel("Clave de traslado").selectOption("6");
  await page.getByLabel("Vía de ingreso").selectOption({ index: 1 });
  await page.getByLabel("Servicio de origen").selectOption({ index: 1 });
  await page.getByLabel("Sala o cama de origen (opcional)").pressSequentially("Cama sintética 1");
  await page.getByLabel("Recinto de destino").selectOption({ index: 1 });
  await page.getByLabel("Tipo de móvil requerido").selectOption({ index: 1 });

  const observaciones = page.getByLabel("Observaciones (opcional)");
  const registrar = page.getByRole("button", { name: "Registrar solicitud" });
  const valor = "Observación sintética A";
  await observaciones.pressSequentially(valor);
  await observaciones.press("Tab");

  await expect(registrar).toBeFocused();
  await expect(observaciones).toHaveValue(valor);
});

test("el alta recupera el mismo folio tras un reintento simultáneo y una respuesta perdida", async ({ page }) => {
  const codigoPaciente = "PAC-6292911";
  await crearPaciente(codigoPaciente);
  await iniciarSesion(page, correoEfectivo, clave);
  await page.goto("/consola/solicitudes/nueva");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);

  await page.getByLabel(/Código sintético del paciente/).fill(codigoPaciente);
  await page.getByLabel("Clave de traslado").selectOption("6");
  await page.getByLabel("Vía de ingreso").selectOption({ index: 1 });
  await page.getByLabel("Servicio de origen").selectOption({ index: 1 });
  await page.getByLabel("Recinto de destino").selectOption({ index: 1 });
  await page.getByLabel("Tipo de móvil requerido").selectOption({ index: 1 });
  await page.getByLabel("Observaciones (opcional)").fill(MARCA);

  let folio = 0;
  let id = "";
  await page.route("**/api/solicitudes", async (route) => {
    const [primera, repetida] = await Promise.all([route.fetch(), route.fetch()]);
    expect(primera.status()).toBe(201);
    expect(repetida.status()).toBe(201);
    const original = await primera.json() as { id: string; folio: number };
    expect(await repetida.json()).toEqual(original);
    ({ id, folio } = original);
    solicitudes.push(id);
    await route.abort("connectionreset");
  }, { times: 1 });

  const registrar = page.getByRole("button", { name: "Registrar solicitud", exact: true });
  await registrar.click();
  await expect(page.getByText("No se pudo registrar la solicitud. Intente nuevamente.")).toBeVisible();
  await registrar.click();
  await expect(page.getByRole("status")).toContainText(`Solicitud registrada. Folio N.º ${folio}`);
  const [registro] = await consultar<{ total: number }>(
    "SELECT count(*)::int AS total FROM public.evento WHERE agregado_id = $1 AND tipo = 'registrar'",
    [id],
  );
  expect(registro?.total).toBe(1);
});

test("T6: captura estados vacío y error de carga", async ({ page }) => {
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page, `${CONSULTA_BANDEJA}&q=999999999`);
  await expect(page.getByText("No hay solicitudes con estos filtros.")).toBeVisible();
  await page.screenshot({
    path: join(DIRECTORIO_EVIDENCIA, "bandeja-estado-vacio.png"),
    fullPage: true,
  });

  await page.route("**/api/bandeja**", (route) => route.abort());
  await abrirBandeja(page);
  await expect(page.getByTestId("bandeja-estado-vivo")).toHaveText("Actualización en vivo activa.", {
    timeout: 15_000,
  });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("alert")).toContainText("No se pudo actualizar la bandeja.");
  await page.screenshot({
    path: join(DIRECTORIO_EVIDENCIA, "bandeja-estado-error.png"),
    fullPage: true,
  });
});

test("T6: bandeja cumple axe WCAG 2.2 AA", async ({ page }) => {
  const { id } = await crearSolicitud();
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page);
  await expect(page.locator(`[data-testid="bandeja-fila-${id}"]:visible`)).toBeVisible();
  await expectSinViolacionesAxe(page);
});

test("T6: movimiento reducido no ejecuta transforms activos en la bandeja", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { id } = await crearSolicitud();
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page);
  await expect(page.locator(`[data-testid="bandeja-fila-${id}"]:visible`)).toBeVisible();

  const transformsActivos = await page.evaluate(() => {
    const bandeja = document.querySelector('[aria-labelledby="bandeja-titulo-lista"]');
    if (!bandeja) throw new Error("No se encontró la bandeja.");
    return bandeja
      .getAnimations({ subtree: true })
      .filter((animacion) => animacion.playState === "running")
      .filter((animacion) => {
        const efecto = animacion.effect;
        return (
          efecto instanceof KeyframeEffect &&
          efecto
            .getKeyframes()
            .some((fotograma) => "transform" in fotograma && fotograma.transform !== "none")
        );
      }).length;
  });
  expect(transformsActivos).toBe(0);
});

test("CP-01 / KPI-S3: alta clave 6 Registrada con folio visible en la bandeja en ≤ 5 s", async ({ page }) => {
  const { id } = await crearSolicitud();
  const codigoPaciente = `PAC-9${randomInt(10_000, 99_999)}`;
  await crearPaciente(codigoPaciente);
  await iniciarSesion(page, correoEfectivo, clave);
  await abrirBandeja(page, "/consola/solicitudes");

  await expect(page.getByTestId("bandeja-estado-vivo")).toHaveText("Actualización en vivo activa.", {
    timeout: 15_000,
  });
  const paginacion = page.getByRole("navigation", { name: "Paginación de la bandeja" });
  const textoPagina = (await paginacion.textContent()) ?? "";
  const [, paginaInicialTexto, paginasTexto] = textoPagina.match(/Página (\d+) de (\d+)/) ?? [];
  const paginas = Number(paginasTexto);
  let paginaActual = Number(paginaInicialTexto);
  expect(paginaActual).toBeGreaterThan(0);
  expect(paginas).toBeGreaterThan(0);
  while (paginaActual < paginas) {
    await paginacion.getByRole("link", { name: "Siguiente" }).click();
    paginaActual += 1;
    await page.waitForURL(new RegExp(`pagina=${paginaActual}`));
    await expect(paginacion).toContainText(`Página ${paginaActual} de ${paginas}`);
  }
  const textoUltimaPagina = (await paginacion.textContent()) ?? "";
  const [, , paginasFinalesTexto] =
    textoUltimaPagina.match(/Página (\d+) de (\d+) · (?:\d+) solicitudes?/) ?? [];
  expect(paginaActual).toBe(Number(paginasFinalesTexto));
  // Lo que importa: la solicitud recién creada aparece en la bandeja, sin depender del total acumulado.
  await expect(page.locator(`[data-testid="bandeja-fila-${id}"]:visible`)).toBeVisible();
  await expect(page.getByTestId("bandeja-estado-vivo")).toHaveText("Actualización en vivo activa.", {
    timeout: 15_000,
  });

  const formulario = await page.context().newPage();
  await formulario.goto("/consola/solicitudes/nueva");
  await expect(formulario.locator("astro-island[ssr]")).toHaveCount(0);
  await formulario.getByLabel(/Código sintético del paciente/).fill(codigoPaciente);
  await formulario.getByLabel("Clave de traslado").selectOption("6");
  await formulario.getByLabel("Vía de ingreso").selectOption({ index: 1 });
  await formulario.getByLabel("Servicio de origen").selectOption({ index: 1 });
  await formulario.getByLabel("Recinto de destino").selectOption({ index: 1 });
  await formulario.getByLabel("Tipo de móvil requerido").selectOption({ index: 1 });
  await formulario.getByLabel("Observaciones (opcional)").fill(MARCA);
  await formulario.evaluate(() => {
    const form = document.querySelector("form");
    if (!form) throw new Error("No se encontró el formulario de alta.");
    form.addEventListener(
      "submit",
      () => {
        document.documentElement.dataset.cp01SubmitAt = String(performance.now());
      },
      { once: true },
    );
  });

  await formulario.getByRole("button", { name: "Registrar solicitud" }).click();
  const estadoAlta = formulario.getByRole("status");
  await expect(estadoAlta).toContainText("Solicitud registrada. Folio N.º");
  const textoAlta = (await estadoAlta.textContent()) ?? "";
  const folio = Number(textoAlta.match(/Folio N\.º\s*(\d+)/)?.[1]);
  expect(folio).toBeGreaterThan(0);
  const hrefEvaluar = await formulario.getByRole("link", { name: "Evaluar la solicitud" }).getAttribute("href");
  const idAlta = hrefEvaluar?.split("/").at(-1) ?? "";
  expect(idAlta).toMatch(/^[0-9a-f-]{36}$/i);
  solicitudes.push(idAlta);

  const fila = page.locator(`[data-testid="bandeja-fila-${idAlta}"]:visible`);
  await expect(fila.getByText("Registrada", { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(fila.getByText(new RegExp(`^(?:Solicitud )?${folio}$`))).toBeVisible({ timeout: 5000 });
  const transcurridoMs = await formulario.evaluate(() =>
    performance.now() - Number(document.documentElement.dataset.cp01SubmitAt),
  );
  expect(transcurridoMs).toBeLessThanOrEqual(5000);

  const [registro] = await consultar(
    `SELECT s.clave_id, s.estado, s.folio, EXISTS (
       SELECT 1 FROM public.evento e
       WHERE e.agregado = 'solicitud_traslado' AND e.agregado_id = s.id
         AND e.tipo = 'registrar' AND e.estado_nuevo = 'registrada'
     ) AS evento_registrar
     FROM public.solicitud_traslado s WHERE s.id = $1`,
    [idAlta],
  );
  expect(registro).toEqual({ clave_id: 6, estado: "registrada", folio, evento_registrar: true });
  await expect(page.getByTestId("bandeja-resumen-cambios")).toHaveText(
    "1 solicitudes nuevas o cambiadas",
    { timeout: 5000 },
  );

  const cambio = await page.evaluate(async (solicitudId) => {
    const inicio = performance.now();
    const respuesta = await fetch("/api/solicitudes/evaluacion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        solicitudId,
        accion: "programar",
        programadaPara: "2027-01-01T13:00:00.000Z",
      }),
    });
    return { status: respuesta.status, inicio };
  }, idAlta);
  expect(cambio.status).toBe(201);
  await expect(fila).toContainText("Programada", { timeout: 5000 });
  const tiempoCambioMs = await page.evaluate(
    (inicio) => performance.now() - inicio,
    cambio.inicio,
  );
  expect(tiempoCambioMs).toBeLessThanOrEqual(5000);
});
