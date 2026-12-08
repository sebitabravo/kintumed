import pg from "pg";
import { devices, expect, test, type Page } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

// KIN-014 (CU-07, Tabla 15) + KIN-047: ciclo completo desde consola hasta FAT cerrada por la tripulación.
let db: pg.Client;
let operadora: UsuarioSintetico;
let tango: UsuarioSintetico;
let charly: UsuarioSintetico;
let movilId: number;
let tipoMovilId: number;
let claveId: number;
let contadorPaciente = 0;

// CU-07 2a necesita una bandeja de móviles compatibles vacía. `listar_moviles_compatibles`
// (supabase/migrations/00036) no filtra por recinto ni base: su único ámbito de descarte es
// `nivel_tipo_movil(movil) >= nivel(requerido)`. Requerir el tipo de nivel máximo (AVA, D-69) acota el
// fixture a los móviles de ese tipo y saca al spec de la acumulación de móviles ATS disponibles.
async function programarSolicitud(page: Page, tipoRequeridoId = tipoMovilId): Promise<string> {
  contadorPaciente += 1;
  await page.goto("/consola/solicitudes/nueva");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByLabel(/Código sintético del paciente/).fill(`PAC-${810000 + contadorPaciente}`);
  await page.getByLabel("Clave de traslado").selectOption(String(claveId));
  await page.getByLabel("Vía de ingreso").selectOption({ index: 1 });
  await page.getByLabel("Servicio de origen").selectOption({ index: 1 });
  await page.getByLabel("Recinto de destino").selectOption({ index: 1 });
  await page.getByLabel("Tipo de móvil requerido").selectOption(String(tipoRequeridoId));
  await page.getByRole("button", { name: "Registrar solicitud" }).click();
  await expect(page.getByRole("status")).toContainText("Solicitud registrada. Folio N.º");
  const href = await page.getByRole("link", { name: "Evaluar la solicitud" }).getAttribute("href");
  await page.goto(href!);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByLabel("Programar traslado").check();
  await page.getByLabel("Fecha y hora de la programación").fill("2099-12-31T12:00");
  await page.getByRole("button", { name: "Programar traslado", exact: true }).click();
  await expect(page.getByText("Estado: Programada")).toBeVisible();
  return href!.split("/").at(-1)!;
}

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const tipo = await db.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'AVA'");
  tipoMovilId = tipo.rows[0]!.id;
  const clave = await db.query<{ id: number }>(
    "SELECT id FROM public.clave_traslado WHERE vigente AND NOT requiere_cama ORDER BY id LIMIT 1",
  );
  claveId = clave.rows[0]!.id;
  // El cierre libera el móvil. Retirar fixtures de corridas anteriores preserva la historia y aísla CU-07 2a.
  await db.query("UPDATE public.movil SET vigente = false WHERE numero LIKE 'U14-%' AND vigente");
  const base = await db.query<{ id: number }>(
    `INSERT INTO public.base (id, codigo, nombre, vigente)
     SELECT n, 'B14-' || n, 'Base sintética KIN-014 UI ' || n, true FROM generate_series(32100, 32767) n
     WHERE NOT EXISTS (SELECT 1 FROM public.base WHERE id = n OR codigo = 'B14-' || n)
     ORDER BY n LIMIT 1 RETURNING id`,
  );
  const movil = await db.query<{ id: number }>(
    `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado, vigente)
     SELECT n, 'U14-' || n, $1, $2, 'disponible', true FROM generate_series(32100, 32767) n
     WHERE NOT EXISTS (SELECT 1 FROM public.movil WHERE id = n OR numero = 'U14-' || n)
     ORDER BY n LIMIT 1 RETURNING id`,
    [tipoMovilId, base.rows[0]!.id],
  );
  movilId = movil.rows[0]!.id;
  operadora = await asegurarUsuarioSintetico(db, {
    correo: "operadora.kin014ui.e2e@kintumed.local",
    rol: "operadora",
    nombre: "Operadora sintética KIN-014 UI",
    cargo: "Operadora",
  });
  tango = await asegurarUsuarioSintetico(db, {
    correo: "tango.kin014ui.e2e@kintumed.local",
    rol: "tripulacion",
    nombre: "Tango sintético KIN-014 UI",
    cargo: "TENS",
  });
  charly = await asegurarUsuarioSintetico(db, {
    correo: "charly.kin014ui.e2e@kintumed.local",
    rol: "tripulacion",
    nombre: "Charly sintético KIN-014 UI",
    cargo: "Conductor",
  });
});

test.afterAll(async () => {
  try {
    if (movilId) await db.query("UPDATE public.movil SET vigente = false WHERE id = $1", [movilId]);
  } finally {
    await db?.end();
  }
});

test("el traslado pasa de la consola a la FAT y termina cerrado", { tag: "@critical" }, async ({
  baseURL,
  browser,
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await iniciarSesion(page, operadora.correo, operadora.clave);
  const solicitudId = await programarSolicitud(page);

  await expect(page.getByRole("heading", { name: "Asignar móvil y tripulación" })).toBeVisible();
  const confirmar = page.getByRole("button", { name: "Confirmar despacho" });
  await expect(page.locator("#despacho-movil")).toBeVisible();
  await expectSinViolacionesAxe(page);

  // 4a: sin Charly se bloquea la confirmación con el motivo.
  await page.locator("#despacho-movil").selectOption(String(movilId));
  await page.locator("#despacho-funcionario-0").selectOption(tango.id);
  await confirmar.click();
  await expect(page.getByRole("alert")).toContainText("al menos un Tango y un Charly");

  await page.locator("#despacho-funcionario-1").selectOption(charly.id);
  await confirmar.click();
  await expect(page.getByText("Estado: Despachada")).toBeVisible();

  const { rows } = await db.query<{
    id: string; numero_fat: number; tripulantes: number; movil: string; estado: string;
  }>(
    `SELECT a.id, a.numero_fat, m.estado AS movil, a.estado,
            (SELECT count(*)::int FROM public.tripulante_atencion t WHERE t.atencion_id = a.id) AS tripulantes
     FROM public.atencion_traslado a JOIN public.movil m ON m.id = a.movil_id
     WHERE a.solicitud_id = $1`,
    [solicitudId],
  );
  expect(rows).toHaveLength(1);
  const fat = rows[0]!;
  expect(fat).toMatchObject({ tripulantes: 2, movil: "despachado", estado: "despachada" });

  await test.step("La tripulación abre la FAT asignada y cierra el traslado", async () => {
    const dispositivo = await browser.newContext({ ...devices["Pixel 5"], baseURL, reducedMotion: "reduce" });
    try {
      const pwa = await dispositivo.newPage();
      await iniciarSesion(pwa, tango.correo, tango.clave);
      await expect(pwa.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();
      await pwa.getByRole("link", { name: new RegExp(`FAT.*${fat.numero_fat}\\b`) }).click();
      await expect(pwa.getByRole("heading", { name: new RegExp(`FAT.*${fat.numero_fat}\\b`) })).toBeVisible();

      const hito = (nombre: string) => pwa.getByRole("button", { name: `Registrar ${nombre}`, exact: true });
      for (const nombre of ["salida", "recepción", "transporte", "llegada"]) {
        await expect(hito(nombre)).toBeEnabled();
        await hito(nombre).click();
      }

      await pwa.locator("#control-glasgow").fill("15");
      await pwa.getByRole("button", { name: "Registrar control" }).click();
      await pwa.locator("#entrega-recintoId").selectOption({ index: 1 });
      await pwa.locator("#entrega-receptorNombre").fill("Ana Sintética");
      await pwa.locator("#entrega-receptorCargo").fill("Enfermera sintética");
      await pwa.locator("#entrega-conforme").check();
      await pwa.locator("#entrega-enviar").click();

      for (const nombre of ["regreso", "en base", "disponible"]) {
        await expect(hito(nombre)).toBeEnabled();
        await hito(nombre).click();
      }
      await pwa.locator("#cierre-cerrar").click();
      await pwa.locator("#cierre-confirmar-si").click();
      await expect(pwa.getByTestId("cierre-atencion")).toContainText("La atención está cerrada.", { timeout: 60_000 });
    } finally {
      await dispositivo.close();
    }
  });

  const cierre = await db.query(
    `SELECT s.estado AS solicitud, a.estado AS atencion, m.estado AS movil, m.id AS movil_id,
       (SELECT count(*)::int FROM public.hito_atencion h WHERE h.atencion_id = a.id) AS hitos,
       EXISTS (SELECT FROM public.evento e WHERE e.agregado_id = s.id AND e.tipo = 'registrar'
         AND e.actor_id = $2 AND e.ocurrido_en IS NOT NULL AND e.recibido_en IS NOT NULL) AS alta_auditada,
       EXISTS (SELECT FROM public.evento e WHERE e.agregado_id = a.id AND e.tipo = 'hito_despacho'
         AND e.actor_id = $2 AND e.ocurrido_en IS NOT NULL AND e.recibido_en IS NOT NULL) AS despacho_auditado,
       EXISTS (SELECT FROM public.evento e WHERE e.agregado_id = a.id AND e.tipo = 'cerrar_atencion'
         AND e.actor_id = $3 AND e.ocurrido_en IS NOT NULL AND e.recibido_en IS NOT NULL) AS cierre_auditado
     FROM public.solicitud_traslado s JOIN public.atencion_traslado a ON a.solicitud_id = s.id
     JOIN public.movil m ON m.id = a.movil_id WHERE a.id = $1`,
    [fat.id, operadora.id, tango.id],
  );
  expect(cierre.rows).toEqual([{
    solicitud: "cerrada", atencion: "cerrada", movil: "disponible", movil_id: movilId, hitos: 9,
    alta_auditada: true, despacho_auditado: true, cierre_auditado: true,
  }]);
});

test("CU-07 2a: sin móviles compatibles se informa y la solicitud sigue programada", async ({ page }) => {
  test.setTimeout(120_000);
  await db.query("UPDATE public.movil SET vigente = false WHERE id = $1", [movilId]);
  await iniciarSesion(page, operadora.correo, operadora.clave);
  const id = await programarSolicitud(page);
  await expect(page.getByText("No hay móviles disponibles del tipo requerido")).toBeVisible();
  const { rows } = await db.query<{ estado: string }>("SELECT estado FROM public.solicitud_traslado WHERE id = $1", [id]);
  expect(rows[0]!.estado).toBe("programada");
});

test("RF-25: una solicitud programada sin fecha pide fijarla antes de asignar el móvil", async ({ page }) => {
  test.setTimeout(120_000);
  // Estado al que llega una clave con cama tras `cama_confirmada`: programada, sin fecha.
  const paciente = await db.query<{ id: string }>(
    `INSERT INTO public.paciente (codigo_sintetico, es_sintetico, prevision, edad)
     VALUES ('PAC-819001', TRUE, 'sintética', 40) ON CONFLICT (codigo_sintetico) DO UPDATE SET edad = 40 RETURNING id`,
  );
  const creada = await db.query<{ id: string }>(
    `INSERT INTO public.solicitud_traslado
       (recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
        destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
     SELECT now(), (SELECT id FROM public.via_ingreso ORDER BY id LIMIT 1), $1, $2,
            (SELECT id FROM public.servicio ORDER BY id LIMIT 1), $3,
            (SELECT id FROM public.recinto ORDER BY id LIMIT 1), $4, 'programada', now()
     RETURNING id`,
    [operadora.id, claveId, paciente.rows[0]!.id, tipoMovilId],
  );
  const id = creada.rows[0]!.id;
  await iniciarSesion(page, operadora.correo, operadora.clave);
  await page.goto(`/consola/solicitudes/${id}`);
  await expect(page.getByRole("heading", { name: "Fijar la fecha de programación" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Asignar móvil y tripulación" })).toHaveCount(0);

  await page.getByRole("button", { name: "Fijar fecha" }).click();
  await expect(page.getByRole("alert")).toContainText("Indique la fecha y hora");

  await page.getByLabel("Fecha y hora de la programación").fill("2099-12-31T12:00");
  await page.getByRole("button", { name: "Fijar fecha" }).click();
  await expect(page.getByRole("heading", { name: "Asignar móvil y tripulación" })).toBeVisible();
  const { rows } = await db.query<{ programada: boolean; eventos: number }>(
    `SELECT programada_para IS NOT NULL AS programada,
            (SELECT count(*)::int FROM public.evento WHERE agregado_id = s.id AND tipo = 'fijar_programacion') AS eventos
     FROM public.solicitud_traslado s WHERE id = $1`,
    [id],
  );
  expect(rows).toEqual([{ programada: true, eventos: 1 }]);
});
