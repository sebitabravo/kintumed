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
const UUID_DESORDEN_A = "550e8400-e29b-41d4-a716-446655440024";
const UUID_DESORDEN_B = "550e8400-e29b-41d4-a716-446655440025";
const UUID_PERDIDO = "550e8400-e29b-41d4-a716-446655440026";
const UUID_SW = "550e8400-e29b-41d4-a716-446655440027";
const UUID_LOGOUT = "550e8400-e29b-41d4-a716-446655440028";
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

function crearEvento(id: string, versionManifiesto: string, offsetMs = 0): EventoCola {
  return crearEventoCola(
    {
      agregado: "atencion",
      agregadoId: atencionId ?? ID_AGREGADO,
      tipo: "hito_salida",
      datos: { origen: "KIN-017 E2E" },
    },
    {
      usuarioId: tripulacion?.id ?? "550e8400-e29b-41d4-a716-446655440020",
      ahoraMs: AHORA + offsetMs,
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

function crearVersionadoEvento(id: string, version: string | null, offsetMs = 0): EventoCola {
  if (!version) throw new Error("La cola local no guardó la versión del manifiesto.");
  return crearEvento(id, version, offsetMs);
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
    `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)\n     VALUES ($1, $2, 'tango')\n     ON CONFLICT (atencion_id, usuario_id) DO NOTHING`,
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

test("KIN-017 (M5): conserva eventos entre recargas y los elimina tras recibir acuse", async ({ page }) => {
  let liberar: (() => void) | undefined;
  let barrera = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  let aceptar = false;
  const enviados: EventoEnviado[][] = [];

  await page.route("**/api/sync", async (route) => {
    const cuerpo = route.request().postDataJSON() as { eventos: EventoEnviado[] };
    enviados.push(cuerpo.eventos);
    await barrera;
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

  // Asegura que la petición llegó antes de liberar la barrera
  await expect.poll(() => enviados.length).toBe(1);
  liberar?.();

  await page.reload();
  const estadoTrasRecarga = await operarCola(page, "leer");
  expect(estadoTrasRecarga.versionManifiesto).toBe(estadoInicial.versionManifiesto);
  expect(estadoTrasRecarga.eventos).toHaveLength(1);
  expect(estadoTrasRecarga.eventos[0]).toMatchObject({
    id: evento.id,
    usuarioId: tripulacion?.id,
    agregado: evento.agregado,
    agregadoId: evento.agregadoId,
    tipo: evento.tipo,
    ocurridoEn: evento.ocurridoEn,
    datos: evento.datos,
    estado: "pendiente",
  });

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

  // Segunda fase: aceptar y reintentar
  aceptar = true;
  barrera = new Promise<void>((resolver) => {
    liberar = resolver;
  });

  const reintentar = page.getByRole("button", { name: "Reintentar ahora" });
  await expect(reintentar).toBeEnabled();
  await reintentar.click();

  await expect.poll(() => enviados.length).toBe(3);
  liberar?.();

  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "Sin eventos pendientes de sincronizar.",
  );
  await expect.poll(async () => (await operarCola(page, "leer")).eventos.length).toBe(0);

  expect(enviados).toHaveLength(3);
  expect(enviados.flat().every((enviado) => enviado.id === UUID_ACK)).toBe(true);
  expect(enviados.flat().every((enviado) => enviado.ocurridoEn === evento.ocurridoEn)).toBe(true);
});

test("KIN-017 (M5): retiene el evento sin red y sincroniza al volver online", async ({ context, page }) => {
  let liberar: (() => void) | undefined;
  const barrera = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  let sinRed = false;
  const enviados: EventoEnviado[][] = [];

  await page.route("**/api/sync", async (route) => {
    if (sinRed) {
      await route.abort("failed");
      return;
    }
    const cuerpo = route.request().postDataJSON() as { eventos: EventoEnviado[] };
    enviados.push(cuerpo.eventos);
    await barrera;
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
  sinRed = true;
  await page.context().setOffline(true);

  try {
    await operarCola(page, "guardar", evento);
    await page.getByRole("button", { name: "Reintentar ahora" }).click();
    await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
      "Sin conexión: se reintentará al recuperar la red.",
    );

    const retenidos = (await operarCola(page, "leer")).eventos;
    expect(retenidos).toHaveLength(1);
    expect(retenidos[0]).toMatchObject({
      id: evento.id,
      usuarioId: tripulacion?.id,
      agregadoId: evento.agregadoId,
      ocurridoEn: evento.ocurridoEn,
      datos: evento.datos,
      estado: "pendiente",
    });
  } finally {
    sinRed = false;
    await context.setOffline(false);
  }

  liberar?.();
  await expect.poll(() => enviados.length).toBe(1);

  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "Sin eventos pendientes de sincronizar.",
  );
  await expect.poll(async () => (await operarCola(page, "leer")).eventos.length).toBe(0);
  expect(enviados).toHaveLength(1);
  expect(enviados[0]?.[0]?.id).toBe(UUID_OFFLINE);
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

test("KIN-017 (T2): fuera de orden con fallo previo conserva A y liquida B cuando el servidor acepta solo B", async ({ page }) => {
  let intento = 0;
  await page.route("**/api/sync", async (route) => {
    intento++;
    const cuerpo = route.request().postDataJSON() as { eventos: EventoEnviado[] };
    if (intento === 1) {
      // El servidor liquida B pero no A
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          resultados: cuerpo.eventos.map(({ id }) =>
            id === UUID_DESORDEN_B ? { id, estado: "aceptado" } : { id, estado: "en_revision" },
          ),
        }),
      });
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
  const eventoA = crearVersionadoEvento(UUID_DESORDEN_A, estadoInicial.versionManifiesto, 0);
  const eventoB = crearVersionadoEvento(UUID_DESORDEN_B, estadoInicial.versionManifiesto, 1_000);

  await operarCola(page, "guardar", eventoA);
  await operarCola(page, "guardar", eventoB);

  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "1 evento en revisión",
  );

  const restantes = (await operarCola(page, "leer")).eventos;
  expect(restantes).toHaveLength(1);
  expect(restantes[0]?.id).toBe(UUID_DESORDEN_A);
  expect(restantes[0]?.estado).toBe("en_revision");
});

test("KIN-017 (T2): respuesta perdida con almacén durable no duplica el evento y el servidor recibe duplicado", async ({ page }) => {
  let intento = 0;
  const recibidos: EventoEnviado[][] = [];

  await page.route("**/api/sync", async (route) => {
    intento++;
    const cuerpo = route.request().postDataJSON() as { eventos: EventoEnviado[] };
    recibidos.push(cuerpo.eventos);
    if (intento === 1) {
      await route.abort("connectionreset");
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        resultados: cuerpo.eventos.map(({ id }) => ({ id, estado: "duplicado" })),
      }),
    });
  });

  await abrirPwa(page);
  const estadoInicial = await operarCola(page, "leer");
  const evento = crearVersionadoEvento(UUID_PERDIDO, estadoInicial.versionManifiesto);
  await operarCola(page, "guardar", evento);

  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "Sin conexión: se reintentará al recuperar la red.",
  );

  const reintentar = page.getByRole("button", { name: "Reintentar ahora" });
  await reintentar.click();

  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "Sin eventos pendientes de sincronizar.",
  );
  await expect.poll(async () => (await operarCola(page, "leer")).eventos.length).toBe(0);

  expect(recibidos).toHaveLength(2);
  expect(recibidos[0]?.[0]?.id).toBe(UUID_PERDIDO);
  expect(recibidos[1]?.[0]?.id).toBe(UUID_PERDIDO);
});

test("KIN-017 (T3): la cola sobrevive al reinicio o recarga del Service Worker", async ({ page }) => {
  await page.route("**/api/sync", async (route) => {
    await route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
  });

  await abrirPwa(page);
  const estadoInicial = await operarCola(page, "leer");
  const evento = crearVersionadoEvento(UUID_SW, estadoInicial.versionManifiesto);
  await operarCola(page, "guardar", evento);

  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "1 evento pendiente de sincronizar.",
  );

  // Reiniciar SW
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg?.unregister();
  });

  await page.reload();

  const retenidos = (await operarCola(page, "leer")).eventos;
  expect(retenidos).toHaveLength(1);
  expect(retenidos[0]?.id).toBe(UUID_SW);
});

test("KIN-017 (B1): pantalla de cierre de sesión muestra el conteo exacto de eventos pendientes", async ({ page }) => {
  await page.route("**/api/sync", async (route) => {
    await route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
  });

  await abrirPwa(page);
  const estadoInicial = await operarCola(page, "leer");
  const evento = crearVersionadoEvento(UUID_LOGOUT, estadoInicial.versionManifiesto);
  await operarCola(page, "guardar", evento);

  await page.goto("/logout");
  await expect(page.getByTestId("logout-aviso")).toContainText(
    "Este dispositivo tiene 1 evento sin sincronizar. Se guardará aquí y se enviará cuando vuelva a ingresar con esta cuenta.",
  );
});
