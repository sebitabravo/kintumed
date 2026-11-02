import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import {
  ALMACEN_EVENTOS,
  ALMACEN_META,
  CLAVE_VERSION_MANIFIESTO,
  EVENTO_COLA_ACTUALIZADA,
  NOMBRE_BD_COLA,
  VERSION_BD_COLA,
} from "../../src/lib/sync/constantes";
import { crearEventoCola, type EventoCola } from "../../src/lib/sync/cola";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const CORREO_TRIPULACION = "kin017-cola.e2e@kintumed.local";
const AHORA = Date.parse("2026-10-31T12:00:00.000Z");
const UUID_ACK = "550e8400-e29b-41d4-a716-446655440021";
const UUID_OFFLINE = "550e8400-e29b-41d4-a716-446655440022";
const ID_AGREGADO = "550e8400-e29b-41d4-a716-446655440023";

interface EstadoColaCliente {
  eventos: EventoCola[];
  versionManifiesto: string | null;
}

interface EventoEnviado {
  id: string;
  agregado: string;
  agregadoId: string;
  tipo: string;
  ocurridoEn: string;
  datos: Record<string, unknown>;
}

let db: pg.Client | null = null;
let tripulacion: UsuarioSintetico | null = null;
let atencionId: string | null = null;

async function operarCola(
  page: Page,
  accion: "leer" | "guardar",
  evento?: EventoCola,
): Promise<EstadoColaCliente> {
  return page.evaluate(
    async ({
      accion,
      evento,
      nombreBd,
      versionBd,
      almacenEventos,
      almacenMeta,
      claveVersion,
      eventoActualizada,
    }) => {
      const abrir = indexedDB.open(nombreBd, versionBd);
      const base = await new Promise<IDBDatabase>((resolver, rechazar) => {
        abrir.onsuccess = () => resolver(abrir.result);
        abrir.onerror = () => rechazar(abrir.error ?? new Error("No se pudo abrir IndexedDB."));
      });

      const esperarTransaccion = (transaccion: IDBTransaction): Promise<void> =>
        new Promise((resolver, rechazar) => {
          transaccion.oncomplete = () => resolver();
          transaccion.onerror = () => rechazar(transaccion.error ?? new Error("Falló IndexedDB."));
          transaccion.onabort = () => rechazar(transaccion.error ?? new Error("Se canceló IndexedDB."));
        });

      const leerSolicitud = <T>(solicitud: IDBRequest<T>): Promise<T> =>
        new Promise((resolver, rechazar) => {
          solicitud.onsuccess = () => resolver(solicitud.result);
          solicitud.onerror = () => rechazar(solicitud.error ?? new Error("Falló IndexedDB."));
        });

      try {
        if (accion === "guardar" && evento) {
          const escritura = base.transaction(almacenEventos, "readwrite");
          const escrituraLista = esperarTransaccion(escritura);
          escritura.objectStore(almacenEventos).put(evento);
          await escrituraLista;
          window.dispatchEvent(new Event(eventoActualizada));
        }

        const lectura = base.transaction([almacenEventos, almacenMeta], "readonly");
        const lecturaLista = esperarTransaccion(lectura);
        const eventos = leerSolicitud<EventoCola[]>(lectura.objectStore(almacenEventos).getAll());
        const version = leerSolicitud<string | undefined>(
          lectura.objectStore(almacenMeta).get(claveVersion),
        );
        const [eventosLeidos, versionLeida] = await Promise.all([eventos, version, lecturaLista]);
        return { eventos: eventosLeidos, versionManifiesto: versionLeida ?? null };
      } finally {
        base.close();
      }
    },
    {
      accion,
      evento: evento ?? null,
      nombreBd: NOMBRE_BD_COLA,
      versionBd: VERSION_BD_COLA,
      almacenEventos: ALMACEN_EVENTOS,
      almacenMeta: ALMACEN_META,
      claveVersion: CLAVE_VERSION_MANIFIESTO,
      eventoActualizada: EVENTO_COLA_ACTUALIZADA,
    },
  );
}

function crearEvento(id: string, versionManifiesto: string): EventoCola {
  return crearEventoCola(
    {
      agregado: "atencion",
      agregadoId: atencionId ?? ID_AGREGADO,
      tipo: "hito_salida",
      datos: { origen: "KIN-017 E2E" },
    },
    {
      usuarioId: tripulacion?.id ?? "550e8400-e29b-41d4-a716-446655440020",
      ahoraMs: AHORA,
      versionManifiesto,
      generarUuid: () => id,
    },
  );
}

async function abrirPwa(page: Page): Promise<void> {
  if (!tripulacion) throw new Error("No existe usuario sintético para KIN-017.");
  await page.setViewportSize({ width: 320, height: 800 });
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await page.goto("/pwa/atenciones");
  await expect(page.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();
  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "Sin eventos pendientes de sincronizar.",
  );
}

function crearVersionadoEvento(id: string, version: string | null): EventoCola {
  if (!version) throw new Error("La cola local no guardó la versión del manifiesto.");
  return crearEvento(id, version);
}

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  tripulacion = await asegurarUsuarioSintetico(db, {
    correo: CORREO_TRIPULACION,
    rol: "tripulacion",
    nombre: "Tripulación sintética KIN-017 E2E",
    cargo: "Tripulante de prueba",
  });

  const { rows } = await db.query<{ id: string }>(
    "SELECT id::text AS id FROM public.atencion_traslado ORDER BY numero_fat, id LIMIT 1",
  );
  atencionId = rows[0]?.id ?? null;
  if (!atencionId) throw new Error("Falta una atención sintética; ejecute pnpm db:seed.");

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

test("KIN-017: conserva eventos entre recargas y los elimina tras recibir acuse", async ({ page }) => {
  let aceptar = false;
  const enviados: EventoEnviado[][] = [];
  await page.route("**/api/sync", async (route) => {
    const cuerpo = route.request().postDataJSON() as { eventos: EventoEnviado[] };
    enviados.push(cuerpo.eventos);
    if (!aceptar) {
      await route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        resultados: cuerpo.eventos.map(({ id }) => ({ id, estado: "aceptado" })),
      }),
    });
  });

  await abrirPwa(page);
  const estadoInicial = await operarCola(page, "leer");
  expect(estadoInicial.versionManifiesto).not.toBeNull();
  const evento = crearVersionadoEvento(UUID_ACK, estadoInicial.versionManifiesto);
  await operarCola(page, "guardar", evento);
  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "1 evento pendiente de sincronizar.",
  );

  await page.reload();
  const estadoTrasRecarga = await operarCola(page, "leer");
  expect(estadoTrasRecarga.versionManifiesto).toBe(estadoInicial.versionManifiesto);
  expect(estadoTrasRecarga.eventos).toEqual([evento]);
  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "No se pudieron sincronizar los eventos. Se reintentará automáticamente.",
  );
  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "1 evento pendiente de sincronizar.",
  );

  const sinDesborde = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(sinDesborde).toBe(true);
  if (process.env.KIN017_SCREENSHOT_PATH) {
    await page.screenshot({ path: process.env.KIN017_SCREENSHOT_PATH, fullPage: true });
  }

  aceptar = true;
  const reintentar = page.getByRole("button", { name: "Reintentar ahora" });
  await expect(reintentar).toBeEnabled();
  await reintentar.click();
  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "Sin eventos pendientes de sincronizar.",
  );
  await expect.poll(async () => (await operarCola(page, "leer")).eventos.length).toBe(0);
  expect(enviados.length).toBeGreaterThanOrEqual(2);
  expect(enviados.flat().every((enviado) => enviado.id === UUID_ACK)).toBe(true);
  expect(enviados.flat().every((enviado) => enviado.ocurridoEn === evento.ocurridoEn)).toBe(true);
  expect((await operarCola(page, "leer")).versionManifiesto).toBe(estadoInicial.versionManifiesto);
});

test("KIN-017: retiene el evento sin red y sincroniza al volver online", async ({ context, page }) => {
  const enviados: EventoEnviado[] = [];
  await page.route("**/api/sync", async (route) => {
    const cuerpo = route.request().postDataJSON() as { eventos: EventoEnviado[] };
    enviados.push(...cuerpo.eventos);
    if (!(await page.evaluate(() => navigator.onLine))) {
      await route.abort("internetdisconnected");
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        resultados: cuerpo.eventos.map(({ id }) => ({ id, estado: "aceptado" })),
      }),
    });
  });

  await abrirPwa(page);
  const estadoInicial = await operarCola(page, "leer");
  const evento = crearVersionadoEvento(UUID_OFFLINE, estadoInicial.versionManifiesto);
  await operarCola(page, "guardar", evento);
  await page.context().setOffline(true);
  try {
    await page.getByRole("button", { name: "Reintentar ahora" }).click();
    await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
      "Sin conexión: se reintentará al recuperar la red.",
    );
    const retenidos = (await operarCola(page, "leer")).eventos;
    expect(retenidos).toHaveLength(1);
    expect(retenidos[0]).toMatchObject({
      id: evento.id,
      agregadoId: evento.agregadoId,
      ocurridoEn: evento.ocurridoEn,
      datos: evento.datos,
      estado: "pendiente",
    });
    expect(retenidos[0]?.intentos).toBeGreaterThan(0);
  } finally {
    await context.setOffline(false);
  }

  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "Sin eventos pendientes de sincronizar.",
  );
  await expect.poll(async () => (await operarCola(page, "leer")).eventos.length).toBe(0);
  expect(enviados.length).toBeGreaterThanOrEqual(1);
  expect(enviados.every((enviado) => enviado.id === UUID_OFFLINE)).toBe(true);
  expect(enviados.every((enviado) => enviado.ocurridoEn === evento.ocurridoEn)).toBe(true);
});

test("KIN-017: anuncia que la cola local no puede abrirse", async ({ context, page }) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { configurable: true, value: undefined });
  });
  if (!tripulacion) throw new Error("No existe usuario sintético para KIN-017.");
  await page.setViewportSize({ width: 320, height: 800 });
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await page.goto("/pwa/atenciones");
  await expect(page.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();
  await expect(page.locator("[data-indicador-cola] p")).toHaveAttribute("role", "alert");
  await expect(page.getByRole("alert")).toHaveText(
    "No se pudo abrir la cola local; los eventos no se pueden guardar en este dispositivo.",
  );
});
