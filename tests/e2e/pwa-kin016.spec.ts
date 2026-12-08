import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const CORREO_TRIPULACION = "tripulacion-pwa.e2e@kintumed.local";
const CORREO_OPERADORA = "operadora-pwa.e2e@kintumed.local";
const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let db: pg.Client;
let tripulacion: UsuarioSintetico;
let operadora: UsuarioSintetico;
let atencion: { id: string; numero_fat: number; codigo_sintetico: string };

async function medirLcp(page: Page): Promise<number> {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const observador = new PerformanceObserver((lista) => {
          const entrada = lista.getEntries().at(-1);
          if (entrada) {
            observador.disconnect();
            resolve(entrada.startTime);
          }
        });
        observador.observe({ type: "largest-contentful-paint", buffered: true });
        window.setTimeout(() => {
          observador.disconnect();
          reject(new Error("PerformanceObserver no informó LCP."));
        }, 3_000);
      }),
  );
}

async function medirRutaPwa(page: Page, ruta: string, nombreTitulo: RegExp): Promise<void> {
  const inicio = Date.now();
  const respuesta = await page.goto(ruta);
  await expect(page.getByRole("heading", { name: nombreTitulo })).toBeVisible();
  expect(respuesta?.status()).toBe(200);
  expect(Date.now() - inicio).toBeLessThan(2_000);
  expect(await medirLcp(page)).toBeLessThan(2_500);
}

async function rutasEnCachePwa(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const nombres = (await caches.keys()).filter((nombre) =>
      nombre.startsWith("kintumed-pwa-paginas-"),
    );
    const rutas = await Promise.all(
      nombres.map(async (nombre) =>
        (await (await caches.open(nombre)).keys()).map((solicitud) =>
          new URL(solicitud.url).pathname,
        ),
      ),
    );
    return rutas.flat().sort();
  });
}

// Abre la FAT con red y deja el reloj del navegador a 60 s del vencimiento que el servidor renderizó.
// `antesDeRecargar` permite preparar la recarga (p. ej., bloquear un script) sin repetir el setup.
async function abrirFatConVencimientoCercano(
  page: Page,
  antesDeRecargar?: () => Promise<void>,
): Promise<void> {
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  const ruta = `/pwa/atenciones/${atencion.id}`;
  await page.goto(ruta);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
  await expect.poll(() => rutasEnCachePwa(page)).toContain(ruta);

  const expira = await page.locator("html").getAttribute("data-sesion-expira");
  expect(expira).not.toBeNull();
  await page.clock.install({ time: new Date((Number(expira) - 60) * 1000) });
  await antesDeRecargar?.();
  await page.reload();
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
}

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();

  tripulacion = await asegurarUsuarioSintetico(db, {
    correo: CORREO_TRIPULACION,
    rol: "tripulacion",
    nombre: "Tripulación PWA E2E",
    cargo: "Paramédico de prueba",
  });
  operadora = await asegurarUsuarioSintetico(db, {
    correo: CORREO_OPERADORA,
    rol: "operadora",
    nombre: "Operadora PWA E2E",
    cargo: "Operadora de prueba",
  });

  const { rows } = await db.query<{ id: string; numero_fat: number; codigo_sintetico: string }>(
    `SELECT a.id::text AS id, a.numero_fat, p.codigo_sintetico
     FROM public.atencion_traslado a
     JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
     JOIN public.paciente p ON p.id = s.paciente_id
     ORDER BY a.numero_fat, a.id LIMIT 1`,
  );
  const primera = rows[0];
  if (!primera) {
    throw new Error("Falta atención en la semilla sintética; ejecute pnpm db:seed.");
  }
  atencion = primera;

  await db.query(
    `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
     VALUES ($1, $2, 'tango')
     ON CONFLICT (atencion_id, usuario_id) DO NOTHING`,
    [atencion.id, tripulacion.id],
  );
});

test.afterAll(async () => {
  if (atencion?.id && tripulacion?.id) {
    await db.query(
      "DELETE FROM public.tripulante_atencion WHERE atencion_id = $1 AND usuario_id = $2",
      [atencion.id, tripulacion.id],
    );
  }
  await db?.end();
});

test("KIN-016: sirve manifiesto web e íconos PNG 192/512 any y maskable sin data: URLs", async ({
  request,
}) => {
  const respuestaManifiesto = await request.get("/manifest.webmanifest");
  expect(respuestaManifiesto.status()).toBe(200);
  const manifiesto = (await respuestaManifiesto.json()) as {
    name: string;
    short_name: string;
    start_url: string;
    scope: string;
    display: string;
    icons: { src: string; sizes: string; type: string; purpose: string }[];
  };

  expect(manifiesto.name).toBe("Kintumed — Traslados de pacientes");
  expect(manifiesto.short_name).toBe("Kintumed");
  expect(manifiesto.start_url).toBe("/pwa/atenciones");
  expect(manifiesto.scope).toBe("/");
  expect(manifiesto.display).toBe("standalone");
  expect(manifiesto.icons).toHaveLength(4);
  expect(
    manifiesto.icons.map((icono) => `${icono.sizes}:${icono.purpose}`).sort(),
  ).toEqual(["192x192:any", "192x192:maskable", "512x512:any", "512x512:maskable"]);

  for (const icono of manifiesto.icons) {
    expect(icono.src.startsWith("data:")).toBe(false);
    expect(icono.type).toBe("image/png");
    expect(["192x192", "512x512"]).toContain(icono.sizes);
    expect(["any", "maskable"]).toContain(icono.purpose);
    const respuestaIcono = await request.get(icono.src);
    expect(respuestaIcono.status()).toBe(200);
    const cuerpo = await respuestaIcono.body();
    expect(cuerpo.subarray(0, 8).equals(FIRMA_PNG)).toBe(true);
  }

  const respuestaSvg = await request.get("/icons/icono-maestro.svg");
  expect(respuestaSvg.status()).toBe(200);
  expect(await respuestaSvg.text()).toContain("<svg");
});

test("KIN-016 / CU-16: la FAT asignada abre desde caché y el fallback offline respeta la sesión", async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await medirRutaPwa(page, "/pwa/atenciones", /Atenciones asignadas/);

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  // Token Hanami del port (T10/S2, D-112): el tema pasó de #0f69b4 a #2C3A8A (DESIGN.md brand).
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#2C3A8A",
  );

  await page.reload();
  await expect(page.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();
  const swControlaPagina = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return false;
    const registro = await navigator.serviceWorker.ready;
    return Boolean(registro.active && navigator.serviceWorker.controller);
  });
  expect(swControlaPagina).toBe(true);

  const rutaFat = `/pwa/atenciones/${atencion.id}`;
  await medirRutaPwa(page, rutaFat, new RegExp(`FAT N.º ${atencion.numero_fat}`));
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
  await expect.poll(() => rutasEnCachePwa(page)).toContain(rutaFat);

  await page.getByRole("button", { name: "Reportar problema" }).click();
  const reporte = page.getByRole("dialog", { name: "Reportar problema" });
  const contexto = reporte.getByLabel("Contexto del reporte");
  await expect(contexto).toHaveValue(/Ruta: \/pwa\/atenciones\/\[id\]/);
  expect(await contexto.inputValue()).not.toContain(atencion.id);
  await reporte.getByRole("button", { name: "Cerrar" }).click();

  await context.setOffline(true);
  try {
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    await page.goto("/pwa/atenciones");
    await expect(page.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();
    await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
    await expect(
      page.getByText("Sin conexión: mostrando la última copia guardada.", { exact: true }),
    ).toBeVisible();

    await page.goto(`/pwa/atencion/${atencion.id}`);
    expect(new URL(page.url()).pathname).toBe(`/pwa/atencion/${atencion.id}`);
    await expect(
      page.getByRole("heading", { name: `FAT N.º ${atencion.numero_fat}` }),
    ).toBeVisible();
    await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
    await expect(
      page.getByText("Sin conexión: mostrando la última copia guardada.", { exact: true }),
    ).toBeVisible();
    const sinDesbordeHorizontal = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(sinDesbordeHorizontal).toBe(true);
    await expectSinViolacionesAxe(page);

    const copia = await page.goto(rutaFat);
    expect(copia?.fromServiceWorker()).toBe(true);
    expect(copia?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe(rutaFat);
    await expect(
      page.getByRole("heading", { name: `FAT N.º ${atencion.numero_fat}` }),
    ).toBeVisible();
    await expect(
      page.getByText("Sin conexión: mostrando la última copia guardada.", { exact: true }),
    ).toBeVisible();
  } finally {
    await context.setOffline(false);
  }

  await page.goto("/pwa/sin-conexion");
  await expect(page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
  await expect(
    page.getByText(
      "Esta ficha no tiene una copia vigente. Conecte el dispositivo a una red e intente nuevamente.",
      { exact: true },
    ),
  ).toBeVisible();

  await page.goto("/logout");
  await page.getByTestId("logout-confirmar").click();
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(() => rutasEnCachePwa(page)).toEqual([]);
});

test("KIN-016: purga las fichas si cambia el usuario o localStorage queda bloqueado", async ({
  page,
}) => {
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await page.goto(`/pwa/atenciones/${atencion.id}`);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();

  await page.evaluate(() => localStorage.setItem("kintumed_pwa_uid", "usuario-sintetico-anterior"));
  await page.goto("/pwa/atenciones");
  await expect.poll(() => rutasEnCachePwa(page)).toEqual([]);

  await page.context().addInitScript(() => {
    const obtener = Storage.prototype.getItem;
    Storage.prototype.getItem = function (clave: string) {
      if (clave === "kintumed_pwa_uid") {
        throw new DOMException("Storage bloqueado", "SecurityError");
      }
      return obtener.call(this, clave);
    };
  });
  await page.goto(`/pwa/atenciones/${atencion.id}`);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
  await page.goto("/pwa/atenciones");
  await expect.poll(() => rutasEnCachePwa(page)).toEqual([]);
});

test("KIN-016: una sesión revocada purga las fichas cacheadas", async ({
  page,
}) => {
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await page.goto(`/pwa/atenciones/${atencion.id}`);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
  await expect.poll(() => rutasEnCachePwa(page)).not.toEqual([]);

  await page.context().clearCookies();
  // Con fetch solo actúa el plugin del SW. Navegar a /login ejecutaría BaseLayout, que purga por su cuenta.
  const respuesta = await page.evaluate(async () => {
    const response = await fetch("/pwa/atenciones", {
      headers: { Accept: "text/html" },
      redirect: "follow",
    });
    return { redirected: response.redirected, pathname: new URL(response.url).pathname };
  });
  expect(respuesta).toEqual({ redirected: true, pathname: "/login" });
  await expect.poll(() => rutasEnCachePwa(page)).toEqual([]);

  await page.goto("/pwa/atenciones");
  await expect(page).toHaveURL(/\/login$/);
});

test("KIN-016: rechaza rol no autorizado en /pwa/atencion/<id> y audita el acceso denegado", async ({
  page,
}) => {
  await iniciarSesion(page, operadora.correo, operadora.clave);

  const ruta = `/pwa/atencion/${atencion.id}`;
  const contarDenegaciones = async (): Promise<number> => {
    const { rows } = await db.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM public.auditoria_acceso
       WHERE usuario_id = $1 AND accion = 'acceso_denegado' AND recurso = $2`,
      [operadora.id, ruta],
    );
    return rows[0]?.total ?? 0;
  };

  const antes = await contarDenegaciones();
  await page.goto(ruta);
  await expect(page).toHaveURL(/\/consola\/solicitudes$/);
  expect(await contarDenegaciones()).toBe(antes + 1);
});

test("KIN-016: una pestaña abierta con red no oculta la FAT al cruzar el sello", async ({ page }) => {
  await abrirFatConVencimientoCercano(page);
  await page.clock.fastForward(61_000);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sesión vencida" })).toBeHidden();
  await expect.poll(() => rutasEnCachePwa(page)).toContain(`/pwa/atenciones/${atencion.id}`);
});

test("KIN-016: una pestaña abierta sin red purga la FAT al vencer la sesión", async ({
  page,
  context,
}) => {
  await abrirFatConVencimientoCercano(page);
  await context.setOffline(true);
  try {
    await page.clock.fastForward(61_000);
    await expect(page.getByRole("heading", { name: "Sesión vencida" })).toBeVisible();
    await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeHidden();
    await expect.poll(() => rutasEnCachePwa(page)).toEqual([]);
  } finally {
    await context.setOffline(false);
  }
});

test("KIN-016: sin módulo cargado, el timer del head oculta la FAT al vencer sin red", async ({
  page,
  context,
}) => {
  // El script del layout no llega: la salvaguarda inline del head es la única que puede actuar.
  let moduloBloqueado = false;
  await abrirFatConVencimientoCercano(page, async () => {
    await page.route(/BaseLayout\.astro\?astro&type=script/, (solicitud) => {
      moduloBloqueado = true;
      return solicitud.abort();
    });
  });
  expect(moduloBloqueado).toBe(true);

  await context.setOffline(true);
  try {
    await page.clock.fastForward(61_000);
    await expect(page.getByRole("heading", { name: "Sesión vencida" })).toBeVisible();
    // El nodo sale del DOM, no solo queda oculto por CSS.
    await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toHaveCount(0);
    await expect.poll(() => rutasEnCachePwa(page)).toEqual([]);
  } finally {
    await context.setOffline(false);
  }
});

test("KIN-016: sin módulo cargado, volver la red recarga la pestaña vencida", async ({
  page,
  context,
}) => {
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  const ruta = `/pwa/atenciones/${atencion.id}`;
  await page.goto(ruta);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
  await expect.poll(() => rutasEnCachePwa(page)).toContain(ruta);
  const expira = await page.locator("html").getAttribute("data-sesion-expira");
  expect(expira).not.toBeNull();

  let moduloBloqueado = false;
  await page.route(/BaseLayout\.astro\?astro&type=script/, (solicitud) => {
    moduloBloqueado = true;
    return solicitud.abort();
  });
  await page.reload();
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
  expect(moduloBloqueado).toBe(true);

  // Sin `clock.install`: el vencimiento se aplica con el evento "offline" del head.
  await page.clock.setFixedTime((Number(expira) + 1) * 1000);
  await context.setOffline(true);
  await expect(page.getByRole("heading", { name: "Sesión vencida" })).toBeVisible();
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toHaveCount(0);

  // Sin módulo, la recuperación la hace el listener "online" del head: recarga y el servidor decide.
  await page.clock.setFixedTime(new Date());
  await context.setOffline(false);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible({ timeout: 15_000 });
});

test("KIN-016: al volver la red, la pestaña vencida recarga y el servidor decide", async ({
  page,
  context,
}) => {
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  const ruta = `/pwa/atenciones/${atencion.id}`;
  await page.goto(ruta);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
  await expect.poll(() => rutasEnCachePwa(page)).toContain(ruta);
  const expira = await page.locator("html").getAttribute("data-sesion-expira");
  expect(expira).not.toBeNull();
  // Solo `setFixedTime`, sin `clock.install`: en nuestras corridas, con install la recarga de recuperación
  // no terminó de cargar (observado, sin causa confirmada).
  await page.clock.setFixedTime((Number(expira) + 1) * 1000);
  await context.setOffline(true);
  await expect(page.getByRole("heading", { name: "Sesión vencida" })).toBeVisible();

  // Con la red de vuelta, el reloj vuelve a la hora real: la sesión sigue vigente en el servidor.
  await page.clock.setFixedTime(new Date());
  await context.setOffline(false);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Sesión vencida" })).toBeHidden();
});

test("KIN-016: al reanudar la pestaña sin red, un vencimiento sin timer oculta la FAT", async ({
  page,
  context,
}) => {
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  const ruta = `/pwa/atenciones/${atencion.id}`;
  await page.goto(ruta);
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
  await expect.poll(() => rutasEnCachePwa(page)).toContain(ruta);
  const expira = await page.locator("html").getAttribute("data-sesion-expira");
  expect(expira).not.toBeNull();

  // Sin red antes del vencimiento: el evento "offline" ocurre con la sesión aún vigente y no oculta nada.
  await context.setOffline(true);
  // Luego el reloj pasa el vencimiento sin disparar timers, como tras dormir el dispositivo.
  // Solo el evento de reanudación puede ocultar la FAT.
  await page.clock.setFixedTime((Number(expira) + 1) * 1000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("heading", { name: "Sesión vencida" })).toBeVisible();
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeHidden();
  await expect.poll(() => rutasEnCachePwa(page)).toEqual([]);
});

test("KIN-016: la FAT offline vence con la sesión y purga su caché", async ({ page, context }) => {
  await abrirFatConVencimientoCercano(page);
  const ruta = `/pwa/atenciones/${atencion.id}`;
  const expira = await page.locator("html").getAttribute("data-sesion-expira");
  expect(expira).not.toBeNull();
  const expiraMs = Number(expira) * 1000;
  await page.clock.setFixedTime(expiraMs - 1000);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(ruta);
    await expect.poll(() => rutasEnCachePwa(page)).toContain(ruta);

    await page.clock.setFixedTime(expiraMs + 1000);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Sesión vencida" })).toBeVisible();
    await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeHidden();
    expect(new URL(page.url()).pathname).toBe(ruta);
    await expect.poll(() => rutasEnCachePwa(page)).toEqual([]);
  } finally {
    await context.setOffline(false);
  }
});
