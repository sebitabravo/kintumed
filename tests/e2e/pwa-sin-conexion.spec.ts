import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer, request as peticionHttp, type Server } from "node:http";
import { extname, resolve } from "node:path";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { comandoSpawn } from "../../scripts/plataforma";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

// Issue #125: /pwa/sin-conexion tiene que volver sola a la ruta pedida cuando vuelve la red.
//
// El fallback offline sale del precache del Service Worker, y en desarrollo ese precache está vacío: vite-pwa
// reemplaza globPatterns por `suppress-warnings.js`, así que PrecacheFallbackPlugin no tiene qué servir. Playwright
// tampoco puede interceptar el script del SW ni sus peticiones, de modo que el precache real solo existe en el
// build (`scripts/pwa/verificar-sw.mjs` lo exige). Por eso esta prueba publica el build de producción —SW, assets
// y fallback— y delega las páginas al servidor de desarrollo de Playwright, sin levantar un runtime de Vercel.
const ORIGEN_PRODUCCION = "http://127.0.0.1:4332";
const PUERTO_PRODUCCION = 4332;
const PUERTO_DESARROLLO = 4331; // playwright.config.ts
const ESTATICOS = resolve(".vercel/output/static");
const RUTA_SW = "sw.js";
const RUTA_FALLBACK = "/pwa/sin-conexion";
const RUTA_INICIO = "/pwa/atenciones";

const CORREO_TRIPULACION = "sin-conexion-pwa.e2e@kintumed.local";

const TIPOS_CONTENIDO: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

let db: pg.Client;
let servidor: Server;
let tripulacion: UsuarioSintetico;
let atencion: { id: string; numero_fat: number };
let rutaSinRespuesta: string | null = null;

// El SW espera 8 s a la red (networkTimeoutSeconds en astro.config.mjs). El servidor calla bastante más, para que
// la página solo pueda venir del respaldo.
const PLAZO_RESPALDO_MS = 12_000;
const SILENCIO_SERVIDOR_MS = 20_000;

test.use({ baseURL: ORIGEN_PRODUCCION });

// Archivo del build que corresponde a la ruta pedida, con `index.html` para directorios.
function archivoEstatico(ruta: string): string | null {
  const limpia = decodeURIComponent(ruta);
  if (limpia.includes("..")) return null;
  const destino = resolve(ESTATICOS, `.${limpia}`);
  if (existsSync(destino) && statSync(destino).isFile()) return destino;
  const indice = resolve(destino, "index.html");
  return existsSync(indice) ? indice : null;
}

async function servirBuild(): Promise<Server> {
  const creado = createServer((solicitud, respuesta) => {
    const url = new URL(solicitud.url ?? "/", ORIGEN_PRODUCCION);
    if (url.pathname === rutaSinRespuesta) {
      const espera = setTimeout(() => respuesta.writeHead(504).end(), SILENCIO_SERVIDOR_MS);
      respuesta.once("close", () => clearTimeout(espera));
      return;
    }
    // vite-pwa registra `/dev-sw.js?dev-sw` en desarrollo; acá ese registro carga el SW del build.
    const rutaBuild = url.pathname === "/dev-sw.js" ? `/${RUTA_SW}` : url.pathname;
    const archivo = archivoEstatico(rutaBuild);
    if (archivo && (solicitud.method === "GET" || solicitud.method === "HEAD")) {
      respuesta.writeHead(200, {
        "cache-control": "no-store",
        "content-type": TIPOS_CONTENIDO[extname(archivo)] ?? "application/octet-stream",
      });
      if (solicitud.method === "HEAD") {
        respuesta.end();
        return;
      }
      createReadStream(archivo).pipe(respuesta);
      return;
    }

    const reenviada = peticionHttp(
      {
        host: "127.0.0.1",
        port: PUERTO_DESARROLLO,
        path: solicitud.url,
        method: solicitud.method,
        headers: { ...solicitud.headers, host: `127.0.0.1:${PUERTO_PRODUCCION}` },
      },
      (respuestaOrigen) => {
        respuesta.writeHead(respuestaOrigen.statusCode ?? 502, respuestaOrigen.headers);
        respuestaOrigen.pipe(respuesta);
      },
    );
    reenviada.on("error", () => {
      respuesta.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      respuesta.end("El servidor de desarrollo no respondió.");
    });
    solicitud.pipe(reenviada);
  });

  await new Promise<void>((listo) => creado.listen(PUERTO_PRODUCCION, "127.0.0.1", listo));
  return creado;
}

async function diagnostico(page: Page): Promise<string> {
  const estado = await page
    .evaluate(async () => {
      const nombres = await globalThis.caches.keys();
      const caches = await Promise.all(
        nombres.map(async (nombre) => ({
          nombre,
          urls: (await (await globalThis.caches.open(nombre)).keys()).map(
            (solicitud) => new URL(solicitud.url).pathname,
          ),
        })),
      );
      return { caches, controlada: Boolean(navigator.serviceWorker.controller) };
    })
    .catch(() => "<sin acceso a caches>");
  const html = await page.content().catch(() => "<sin HTML>");
  return `URL: ${page.url()}\nestado: ${JSON.stringify(estado)}\nHTML:\n${html.slice(0, 3000)}`;
}

async function esperarEncabezado(page: Page, nombre: string | RegExp): Promise<void> {
  try {
    await expect(page.getByRole("heading", { name: nombre })).toBeVisible();
  } catch (error) {
    throw new Error(`${(error as Error).message}\n${await diagnostico(page)}`, { cause: error });
  }
}

// Deja la PWA controlada por el SW del build, con el fallback precacheado, antes de cortar la red.
async function prepararPwa(page: Page): Promise<void> {
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await page.goto(RUTA_INICIO);
  await esperarEncabezado(page, "Atenciones asignadas");
  await page.reload();
  await esperarEncabezado(page, "Atenciones asignadas");

  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registro = await navigator.serviceWorker.ready;
        return Boolean(registro.active && navigator.serviceWorker.controller);
      }),
    )
    .toBe(true);
  // Sin la entrada en el precache la navegación sin red falla con ERR_FAILED en vez de mostrar la página.
  expect(
    await page.evaluate(
      // La entrada del precache lleva ?__WB_REVISION__: se compara sin la cadena de consulta.
      (ruta) => caches.match(ruta, { ignoreSearch: true }).then(Boolean),
      RUTA_FALLBACK,
    ),
  ).toBe(true);
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const build = comandoSpawn("pnpm", ["build"]);
  execFileSync(build.command, build.args, { shell: build.shell, stdio: "ignore" });
  // Paridad con el build que exige scripts/pwa/verificar-sw.mjs: sin el fallback precacheado no hay prueba.
  expect(readFileSync(resolve(ESTATICOS, RUTA_SW), "utf8")).toContain(`url:"pwa/sin-conexion"`);
  servidor = await servirBuild();

  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  tripulacion = await asegurarUsuarioSintetico(db, {
    correo: CORREO_TRIPULACION,
    rol: "tripulacion",
    nombre: "Tripulación sin conexión E2E",
    cargo: "Paramédico de prueba",
  });

  // La última atención no la usan los demás E2E; la asignación se borra en afterAll.
  const { rows } = await db.query<{ id: string; numero_fat: number }>(
    `SELECT a.id::text AS id, a.numero_fat
     FROM public.atencion_traslado a
     ORDER BY a.numero_fat DESC, a.id LIMIT 1`,
  );
  const ultima = rows[0];
  if (!ultima) throw new Error("Falta atención en la semilla sintética; ejecute pnpm db:seed.");
  atencion = ultima;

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
  await new Promise<void>((cerrado) => (servidor ? servidor.close(() => cerrado()) : cerrado()));
});

test("sin red, una navegación PWA sin copia cae en el fallback y conserva la ruta pedida", async ({
  page,
  context,
}) => {
  const rutaPedida = `/pwa/atenciones/${atencion.id}`;
  await prepararPwa(page);

  await context.setOffline(true);
  try {
    await page.goto(rutaPedida);
    await esperarEncabezado(page, "Sin conexión");
    expect(new URL(page.url()).pathname).toBe(rutaPedida);
    await expect(page.getByRole("link", { name: "Reintentar" })).toHaveAttribute("href", page.url());
  } finally {
    await context.setOffline(false);
  }
});

test("al volver la red, el fallback regresa sola a la ruta pedida", async ({ page, context }) => {
  const rutaPedida = `/pwa/atenciones/${atencion.id}`;
  await prepararPwa(page);

  await context.setOffline(true);
  await page.goto(rutaPedida);
  await esperarEncabezado(page, "Sin conexión");
  await context.setOffline(false);

  await esperarEncabezado(page, new RegExp(`FAT N.º ${atencion.numero_fat}`));
  expect(new URL(page.url()).pathname).toBe(rutaPedida);
});

test("una FAT sin copia cae al respaldo si la red existe pero no responde", async ({ page }) => {
  const ruta = `/pwa/atenciones/${atencion.id}`;
  await prepararPwa(page);
  rutaSinRespuesta = ruta;
  try {
    await page.goto(ruta, { timeout: PLAZO_RESPALDO_MS });
    await esperarEncabezado(page, "Sin conexión");
    expect(new URL(page.url()).pathname).toBe(ruta);
    expect(await page.evaluate(() => navigator.onLine)).toBe(true);
  } finally {
    rutaSinRespuesta = null;
  }
});

test("abierta directo al fallback sin red, vuelve sola al inicio de la PWA", async ({
  page,
  context,
}) => {
  await prepararPwa(page);

  await context.setOffline(true);
  try {
    await page.goto(RUTA_FALLBACK);
    await esperarEncabezado(page, "Sin conexión");
    expect(new URL(page.url()).pathname).toBe(RUTA_FALLBACK);
    await expect(page.getByRole("link", { name: "Reintentar" })).toHaveAttribute("href", RUTA_INICIO);
    await context.setOffline(false);

    await expect(page).toHaveURL(new RegExp(`${RUTA_INICIO}$`));
    await esperarEncabezado(page, "Atenciones asignadas");
  } finally {
    await context.setOffline(false);
  }
});
