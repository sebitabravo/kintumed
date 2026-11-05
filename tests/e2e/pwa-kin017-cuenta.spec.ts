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

const CORREO_TRIPULACION = "kin017-cuenta.e2e@kintumed.local";
const UUID_EVENTO = "550e8400-e29b-41d4-a716-446655440031";
const AHORA = Date.parse("2026-10-31T12:00:00.000Z");

interface EstadoColaCliente {
  eventos: EventoCola[];
  versionManifiesto: string | null;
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

async function abrirPwa(page: Page): Promise<void> {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/pwa/atenciones");
  await expect(page.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();
  await expect(page.locator("[data-indicador-cola] [role=status]")).toContainText(
    "Sin eventos pendientes de sincronizar.",
  );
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

test("KIN-017 (N117-03): otra pestaña que cambia de cuenta detiene el envío de la cuenta anterior", async ({
  context,
}) => {
  if (!tripulacion || !atencionId) throw new Error("No existe usuario sintético para KIN-017.");

  const page1 = await context.newPage();
  const page2 = await context.newPage();
  const cuerposEnviados: string[] = [];

  await iniciarSesion(page1, tripulacion.correo, tripulacion.clave);
  await page2.route("**/api/sync", async (route) => {
    cuerposEnviados.push(route.request().postData() ?? "");
    await route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
  });
  await abrirPwa(page2);

  const estadoInicial = await operarCola(page2, "leer");
  if (!estadoInicial.versionManifiesto) {
    throw new Error("La cola local no guardó la versión del manifiesto.");
  }
  const evento = crearEventoCola(
    {
      agregado: "atencion",
      agregadoId: atencionId,
      tipo: "hito_salida",
      datos: { origen: "KIN-017 E2E" },
    },
    {
      usuarioId: tripulacion.id,
      ahoraMs: AHORA,
      versionManifiesto: estadoInicial.versionManifiesto,
      generarUuid: () => UUID_EVENTO,
    },
  );
  await operarCola(page2, "guardar", evento);

  const estadoIndicador = page2.locator("[data-indicador-cola] [role=status]");
  await expect(estadoIndicador).toContainText("1 evento pendiente de sincronizar.");
  await expect(estadoIndicador).toContainText(
    "No se pudieron sincronizar los eventos. Se reintentará automáticamente.",
  );
  await expect.poll(() => cuerposEnviados.length).toBeGreaterThan(0);
  const sentBefore = cuerposEnviados.length;

  await page1.evaluate(() =>
    localStorage.setItem("kintumed_pwa_uid", "550e8400-e29b-41d4-a716-446655440999"),
  );

  await expect(estadoIndicador).toContainText(
    "La cuenta cambió en otra pestaña. Los eventos de la cuenta anterior " +
      "siguen guardados en este dispositivo y no se envían.",
  );
  const estadoTrasCambio = await operarCola(page2, "leer");
  expect(estadoTrasCambio.eventos).toHaveLength(1);
  expect(estadoTrasCambio.eventos[0]?.id).toBe(evento.id);

  const reintentar = page2.getByRole("button", { name: "Reintentar ahora" });
  if (await reintentar.isVisible() && (await reintentar.isEnabled())) {
    await reintentar.click();
  } else {
    await page2.evaluate(() => window.dispatchEvent(new Event("online")));
  }

  let muestrasEstables = 0;
  await expect
    .poll(
      () => {
        muestrasEstables = cuerposEnviados.length === sentBefore ? muestrasEstables + 1 : 0;
        return muestrasEstables;
      },
      { intervals: [100], timeout: 2_000 },
    )
    .toBeGreaterThanOrEqual(10);
  expect(cuerposEnviados).toHaveLength(sentBefore);
});
