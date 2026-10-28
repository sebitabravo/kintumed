import pg from "pg";
import { expect, test } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const CORREO_TRIPULACION = "tripulacion-pwa.e2e@kintumed.local";
const CORREO_OPERADORA = "operadora-pwa.e2e@kintumed.local";
const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let db: pg.Client;
let tripulacion: UsuarioSintetico;
let operadora: UsuarioSintetico;
let atencion: { id: string; numero_fat: number; codigo_sintetico: string };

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
  expect(manifiesto.start_url).toBe("/pwa");
  expect(manifiesto.scope).toBe("/");
  expect(manifiesto.display).toBe("standalone");
  expect(manifiesto.icons).toHaveLength(4);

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

test("KIN-016: sirve /pwa/atencion/<id> offline con sesión activa y purga el caché al cerrar sesión", async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await page.goto("/pwa/atenciones");
  await expect(page.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "rgb(15, 105, 180)",
  );

  const swActivo = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    if (reg.active && !navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), {
          once: true,
        });
      });
    }
    return Boolean(reg.active);
  });
  expect(swActivo).toBe(true);

  await page.goto(`/pwa/atenciones/${atencion.id}`);
  await expect(
    page.getByRole("heading", { name: `FAT N.º ${atencion.numero_fat}` }),
  ).toBeVisible();
  await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();

  // Esperar a que la entrada de caché de la página FAT quede persistida en Cache Storage.
  await expect
    .poll(async () =>
      page.evaluate(async (id) => {
        const cache = await caches.open("kintumed-pwa-paginas-v1");
        const coincidencia = await cache.match(
          new URL(`/pwa/atenciones/${id}`, window.location.origin).toString(),
        );
        return Boolean(coincidencia);
      }, atencion.id),
    )
    .toBe(true);

  await context.setOffline(true);
  try {
    await page.goto(`/pwa/atencion/${atencion.id}`);
    expect(new URL(page.url()).pathname).toBe(`/pwa/atencion/${atencion.id}`);
    await expect(
      page.getByRole("heading", { name: `FAT N.º ${atencion.numero_fat}` }),
    ).toBeVisible();
    await expect(page.getByText(atencion.codigo_sintetico, { exact: true })).toBeVisible();
    const sinDesbordeHorizontal = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(sinDesbordeHorizontal).toBe(true);
    await expectSinViolacionesAxe(page);

    await page.goto(`/pwa/atenciones/${atencion.id}`);
    expect(new URL(page.url()).pathname).toBe(`/pwa/atenciones/${atencion.id}`);
    await expect(
      page.getByRole("heading", { name: `FAT N.º ${atencion.numero_fat}` }),
    ).toBeVisible();
  } finally {
    await context.setOffline(false);
  }

  // Al cerrar sesión, el caché de documentos HTML (/pwa/*) debe purgarse y no exponer la FAT sin sesión.
  await page.goto("/logout");
  await page.getByTestId("logout-confirmar").click();
  await expect(page).toHaveURL(/\/login$/);

  const tieneCacheTrasLogout = await page.evaluate(async () =>
    caches.has("kintumed-pwa-paginas-v1"),
  );
  expect(tieneCacheTrasLogout).toBe(false);

  await context.setOffline(true);
  try {
    let falloNavegacionOffline = false;
    try {
      await page.goto(`/pwa/atencion/${atencion.id}`);
    } catch {
      falloNavegacionOffline = true;
    }
    expect(falloNavegacionOffline).toBe(true);
    await expect(
      page.getByRole("heading", { name: `FAT N.º ${atencion.numero_fat}` }),
    ).toHaveCount(0);
  } finally {
    await context.setOffline(false);
  }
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
