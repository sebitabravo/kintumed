// KIN-022 (#28, HU-06): matriz E2E de los 6 roles en escritorio (chromium) y emulación móvil (Pixel 5).
// Datos sintéticos: código PAC-900022 y cuentas aisladas; `asegurarUsuarioSintetico` usa `randomUUID`
// solo para aislar correos y claves de cada corrida, nunca como valor esperado.
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import pg from "pg";
import { devices, expect, test, type Page } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const FECHA_FIJA = "2099-10-22T12:00:00.000Z";
const CODIGO_PACIENTE = "PAC-900022";
const RUTA_UUID_INVALIDO = "no-es-un-uuid";
const CAPTURAS = join(tmpdir(), "kintumed-e2e-capturas");

let db: pg.Client;
const cuentas: Record<string, UsuarioSintetico> = {};
let pacienteId = "";
let solicitudId = "";
let atencionId = "";
let numeroFat = 0;
let baseFixtureId = 0;
let movilFixtureId = 0;

// `programada_para` sigue en el futuro; el evento previo al despacho debe ocurrir antes del `clock_timestamp()`
// que sella la RPC, para que el orden cronológico del fixture sea el mismo que produce la aplicación.
const EVENTO_CAMA_CONFIRMADA = "2026-10-28T12:00:00.000Z";

const contarDenegaciones = async (usuarioId: string, recurso: string): Promise<number> => {
  const { rows } = await db.query<{ total: number }>(
    `SELECT count(*)::int AS total
     FROM public.auditoria_acceso
     WHERE usuario_id = $1 AND accion = 'acceso_denegado' AND recurso = $2 AND resultado = 'rechazo'`,
    [usuarioId, recurso],
  );
  return rows[0]?.total ?? 0;
};

const snapshotEventosFixture = async (): Promise<Record<string, unknown>[]> => {
  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT * FROM public.evento
     WHERE agregado_id = ANY($1::uuid[])
     ORDER BY id`,
    [[solicitudId, atencionId]],
  );
  return rows;
};

const verificarEventosSinCambios = async (antes: Record<string, unknown>[]): Promise<void> => {
  const despues = await snapshotEventosFixture();
  expect(despues).toHaveLength(antes.length);
  expect(despues).toEqual(antes);
};

const assertMobileTargets = async (page: Page): Promise<void> => {
  const cssPixel = (value: number): number => Math.round(value * 100) / 100;
  const viewport = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.clientWidth);

  const skipLink = page.locator('a[href="#contenido"]');
  await skipLink.focus();
  await expect(skipLink).toBeVisible();
  const skipLinkTarget = await skipLink.boundingBox();
  expect(skipLinkTarget).not.toBeNull();
  expect(cssPixel(skipLinkTarget!.width)).toBeGreaterThanOrEqual(44);
  expect(cssPixel(skipLinkTarget!.height)).toBeGreaterThanOrEqual(44);

  // El rediseño Hanami (D-65) reemplazó la hamburguesa `details` por la franja con desplazamiento horizontal;
  // el equivalente real del objetivo previo es el enlace activo de esa franja en móvil.
  const franjaActivo = page.locator('header nav[aria-label="Navegación móvil"] a[aria-current="page"]');
  await franjaActivo.focus();
  await expect(franjaActivo).toBeVisible();
  const franjaActivoCaja = await franjaActivo.boundingBox();
  expect(franjaActivoCaja).not.toBeNull();
  expect(cssPixel(franjaActivoCaja!.width)).toBeGreaterThanOrEqual(44);
  expect(cssPixel(franjaActivoCaja!.height)).toBeGreaterThanOrEqual(44);

  const targets = await page
    .locator("main a[href], main button, main summary, header nav[aria-label='Navegación móvil'] a[href]")
    .evaluateAll((elements) =>
      elements
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== "hidden";
        })
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            name: element.textContent?.trim().replace(/\s+/g, " ") || element.tagName.toLowerCase(),
            width: rect.width,
            height: rect.height,
          };
        }),
    );

  expect(targets.length).toBeGreaterThan(0);
  for (const target of targets) {
    expect(cssPixel(target.width), `ancho del control «${target.name}»`).toBeGreaterThanOrEqual(44);
    expect(cssPixel(target.height), `alto del control «${target.name}»`).toBeGreaterThanOrEqual(44);
  }
};

const verificarRedireccionDenegada = async (opciones: {
  page: Page;
  usuarioId: string;
  rutaProhibida: string;
  patronDestino: RegExp;
}): Promise<void> => {
  const { page, usuarioId, rutaProhibida, patronDestino } = opciones;
  const antes = await contarDenegaciones(usuarioId, rutaProhibida);
  const rechazo = await page.request.get(rutaProhibida, { maxRedirects: 0 });
  expect(rechazo.status()).toBe(302);
  const location = rechazo.headers().location;
  expect(location).toBeTruthy();

  const respuestaDestino = await page.request.get(new URL(location!, page.url()).href);
  expect(respuestaDestino.status()).toBe(200);
  const destinoFinal = new URL(respuestaDestino.url());
  expect(destinoFinal.pathname).toMatch(patronDestino);

  const respuestaNavegador = await page.goto(destinoFinal.href);
  expect(respuestaNavegador?.status()).toBe(200);
  await expect(page).toHaveURL(patronDestino);
  expect(await contarDenegaciones(usuarioId, rutaProhibida)).toBe(antes + 1);
};

const verificarApiRechazada = async (opciones: {
  page: Page;
  usuarioId: string;
  metodo: HttpMethod;
  ruta: string;
}): Promise<void> => {
  const { page, usuarioId, metodo, ruta } = opciones;
  const antes = await contarDenegaciones(usuarioId, ruta);
  const eventosAntes = await snapshotEventosFixture();
  const origen = new URL(page.url()).origin;
  const respuesta =
    metodo === "GET"
      ? await page.request.get(ruta)
      : metodo === "POST"
        ? await page.request.post(ruta, { headers: { Origin: origen }, data: {} })
        : await page.request.delete(ruta, { headers: { Origin: origen }, data: {} });
  expect(respuesta.status()).toBe(403);
  expect(await respuesta.json()).toEqual({ error: "rol_no_autorizado" });
  expect(await contarDenegaciones(usuarioId, ruta)).toBe(antes + 1);
  await verificarEventosSinCambios(eventosAntes);
};

const ROLES = [
  "operadora",
  "gestor_cama",
  "tripulacion",
  "jefatura",
  "auditor",
  "admin",
] as const;

type Role = (typeof ROLES)[number];
type HttpMethod = "GET" | "POST" | "DELETE";

const ROLES_AUDITORIA: readonly Role[] = ["jefatura", "admin"];

type ApiEndpoint = {
  route: string;
  path: () => string;
} & (
  | { method: HttpMethod; allowedRoles: readonly Role[] }
  | { method: "GET"; auth: "public" | "cron-secret" }
);

const API_ENDPOINTS: readonly ApiEndpoint[] = [
  {
    route: "/api/bandeja",
    method: "GET",
    path: () => "/api/bandeja",
    allowedRoles: ["operadora", "gestor_cama", "jefatura", "auditor", "admin"],
  },
  {
    route: "/api/solicitudes",
    method: "POST",
    path: () => "/api/solicitudes",
    allowedRoles: ["operadora"],
  },
  {
    route: "/api/intentos-cama",
    method: "POST",
    path: () => "/api/intentos-cama",
    allowedRoles: ["gestor_cama"],
  },
  {
    route: "/api/suspensiones-cama",
    method: "POST",
    path: () => "/api/suspensiones-cama",
    allowedRoles: ["gestor_cama"],
  },
  {
    route: "/api/atenciones/{id}/hitos",
    method: "POST",
    path: () => `/api/atenciones/${atencionId}/hitos`,
    allowedRoles: ["tripulacion"],
  },
  {
    route: "/api/atenciones/{id}/cierre",
    method: "GET",
    path: () => `/api/atenciones/${atencionId}/cierre`,
    allowedRoles: ["tripulacion"],
  },
  {
    route: "/api/sync",
    method: "POST",
    path: () => "/api/sync",
    allowedRoles: ["tripulacion"],
  },
  {
    route: "/api/solicitudes/despacho",
    method: "POST",
    path: () => "/api/solicitudes/despacho",
    allowedRoles: ["operadora"],
  },
  {
    route: "/api/solicitudes/despacho/moviles",
    method: "GET",
    path: () => "/api/solicitudes/despacho/moviles",
    allowedRoles: ["operadora"],
  },
  {
    route: "/api/solicitudes/despacho/tripulantes",
    method: "GET",
    path: () => "/api/solicitudes/despacho/tripulantes",
    allowedRoles: ["operadora"],
  },
  {
    route: "/api/solicitudes/programacion",
    method: "POST",
    path: () => "/api/solicitudes/programacion",
    allowedRoles: ["operadora"],
  },
  {
    route: "/api/solicitudes/evaluacion",
    method: "POST",
    path: () => "/api/solicitudes/evaluacion",
    allowedRoles: ["operadora"],
  },
  {
    route: "/api/solicitudes/suspension",
    method: "POST",
    path: () => "/api/solicitudes/suspension",
    allowedRoles: ["operadora"],
  },
  {
    route: "/api/solicitudes/reprogramacion",
    method: "POST",
    path: () => "/api/solicitudes/reprogramacion",
    allowedRoles: ["operadora"],
  },
  {
    route: "/api/admin/auditoria",
    method: "GET",
    path: () => "/api/admin/auditoria",
    allowedRoles: ROLES_AUDITORIA,
  },
  {
    route: "/api/cuenta/clave",
    method: "POST",
    path: () => "/api/cuenta/clave",
    allowedRoles: ROLES,
  },
  {
    route: "/api/admin/usuarios/{id}/cambiar",
    method: "POST",
    path: () => `/api/admin/usuarios/${cuentas.operadora!.id}/cambiar`,
    allowedRoles: ["admin"],
  },
  {
    route: "/api/admin/usuarios/{id}/revocar",
    method: "POST",
    path: () => `/api/admin/usuarios/${cuentas.operadora!.id}/revocar`,
    allowedRoles: ["admin"],
  },
  {
    route: "/api/admin/catalogos",
    method: "POST",
    path: () => "/api/admin/catalogos",
    allowedRoles: ["admin"],
  },
  {
    route: "/api/admin/catalogos/{catalogo}/{id}/vigencia",
    method: "POST",
    path: () => "/api/admin/catalogos/recinto/1/vigencia",
    allowedRoles: ["admin"],
  },
  {
    route: "/api/atenciones/{id}/checklist",
    method: "POST",
    path: () => `/api/atenciones/${atencionId}/checklist`,
    allowedRoles: ["tripulacion"],
  },
  {
    route: "/api/atenciones/{id}/checklist",
    method: "DELETE",
    path: () => `/api/atenciones/${atencionId}/checklist`,
    allowedRoles: ["tripulacion"],
  },
  {
    route: "/api/indicadores",
    method: "GET",
    path: () => "/api/indicadores",
    allowedRoles: ["jefatura"],
  },
  {
    // KIN-027 (CU-12): el middleware niega a operadora, gestor_cama y tripulación; generar archivos queda
    // reservado a jefatura dentro del propio handler (src/lib/exportacion/roles.ts).
    route: "/api/exportacion",
    method: "GET",
    path: () => "/api/exportacion",
    allowedRoles: ["jefatura", "admin", "auditor"],
  },
  {
    // Consultar el historial y generar un archivo tienen roles distintos (KIN-027, CU-12).
    route: "/api/exportacion",
    method: "POST",
    path: () => "/api/exportacion",
    allowedRoles: ["jefatura"],
  },
  {
    route: "/api/health",
    method: "GET",
    path: () => "/api/health",
    auth: "public",
  },
  {
    route: "/api/cron/keep-alive",
    method: "GET",
    path: () => "/api/cron/keep-alive",
    auth: "cron-secret",
  },
  {
    route: "/api/cron/cierre-mes",
    method: "GET",
    path: () => "/api/cron/cierre-mes",
    auth: "cron-secret",
  },
];

const roleMatrix = (endpoint: ApiEndpoint, deniedRoles: readonly Role[]): void => {
  for (const role of deniedRoles) {
    test(`${endpoint.method} ${endpoint.route} deniega ${role}`, async ({ page }) => {
      const cuenta = cuentas[role]!;
      await iniciarSesionMatriz(page, role, cuenta);
      await verificarApiRechazada({
        page,
        usuarioId: cuenta.id,
        metodo: endpoint.method,
        ruta: endpoint.path(),
      });
    });
  }
};

test.beforeAll(async ({ browser }, testInfo) => {
  mkdirSync(CAPTURAS, { recursive: true });
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();

  // D-31 deja inactivas las bases de la semilla y la RPC exige una base vigente. El fixture crea una base y un
  // móvil sintéticos propios (namespace B22-/K22-) y el despacho se ejecuta por el endpoint real.
  const atencionesPrevias = `SELECT at.id FROM public.atencion_traslado at
     JOIN public.solicitud_traslado s ON s.id = at.solicitud_id
     JOIN public.paciente p ON p.id = s.paciente_id
     WHERE p.codigo_sintetico = $1`;
  await db.query(
    `UPDATE public.movil SET estado = 'disponible'
     WHERE estado = 'despachado'
       AND id IN (SELECT a.movil_id FROM public.atencion_traslado a WHERE a.id IN (${atencionesPrevias}))`,
    [CODIGO_PACIENTE],
  );
  await db.query(`DELETE FROM public.hito_atencion WHERE atencion_id IN (${atencionesPrevias})`, [CODIGO_PACIENTE]);
  await db.query(
    `DELETE FROM public.tripulante_atencion
     WHERE atencion_id IN (${atencionesPrevias})`,
    [CODIGO_PACIENTE],
  );
  await db.query(
    `DELETE FROM public.atencion_traslado
     WHERE solicitud_id IN (
       SELECT s.id FROM public.solicitud_traslado s
       JOIN public.paciente p ON p.id = s.paciente_id
       WHERE p.codigo_sintetico = $1
     )`,
    [CODIGO_PACIENTE],
  );
  await db.query(
    `DELETE FROM public.solicitud_traslado
     WHERE paciente_id IN (SELECT id FROM public.paciente WHERE codigo_sintetico = $1)`,
    [CODIGO_PACIENTE],
  );
  await db.query("DELETE FROM public.paciente WHERE codigo_sintetico = $1", [CODIGO_PACIENTE]);
  await db.query("DELETE FROM public.movil WHERE numero LIKE 'K22-%'");
  await db.query("DELETE FROM public.base WHERE codigo LIKE 'B22-%'");

  const definiciones = [
    { clave: "operadora", rol: "operadora", nombre: "Operadora sintética KIN-022" },
    { clave: "gestor_cama", rol: "gestor_cama", nombre: "Gestor sintético KIN-022" },
    { clave: "tripulacion", rol: "tripulacion", nombre: "Tripulación sintética KIN-022" },
    { clave: "tripulacion_ajena", rol: "tripulacion", nombre: "Tripulación ajena KIN-022" },
    { clave: "tripulacion_charly", rol: "tripulacion", nombre: "Tripulación charly sintética KIN-022" },
    { clave: "jefatura", rol: "jefatura", nombre: "Jefatura sintética KIN-022" },
    { clave: "auditor", rol: "auditor", nombre: "Auditor sintético KIN-022" },
    { clave: "admin", rol: "admin", nombre: "Administrador sintético KIN-022" },
  ] as const;

  for (const item of definiciones) {
    cuentas[item.clave] = await asegurarUsuarioSintetico(db, {
      correo: `${item.clave}.kin022.e2e@kintumed.local`,
      rol: item.rol,
      nombre: item.nombre,
      cargo: "Prueba sintética KIN-022",
    });
  }

  const pacienteResp = await db.query<{ id: string }>(
    `INSERT INTO public.paciente (codigo_sintetico, es_sintetico, prevision, edad)
     VALUES ($1, TRUE, 'sintética', 45)
     RETURNING id`,
    [CODIGO_PACIENTE],
  );
  pacienteId = pacienteResp.rows[0]?.id ?? "";

  const baseResp = await db.query<{ id: number }>(
    `INSERT INTO public.base (id, codigo, nombre, vigente)
     SELECT n, 'B22-' || n, 'Base sintética KIN-022 ' || n, true
     FROM generate_series(31999, 31000, -1) n
     WHERE NOT EXISTS (SELECT 1 FROM public.base WHERE id = n OR codigo = 'B22-' || n)
     ORDER BY n DESC LIMIT 1
     RETURNING id`,
  );
  baseFixtureId = baseResp.rows[0]?.id ?? 0;
  if (!baseFixtureId) throw new Error("No quedan identificadores para la base sintética KIN-022.");

  const tipoAtsResp = await db.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'");
  const tipoAtsId = tipoAtsResp.rows[0]?.id;
  if (!tipoAtsId) throw new Error("Falta el tipo de móvil ATS.");

  const movilResp = await db.query<{ id: number }>(
    `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado, vigente)
     SELECT n, 'K22-' || n, $1, $2, 'disponible', true
     FROM generate_series(31999, 31000, -1) n
     WHERE NOT EXISTS (SELECT 1 FROM public.movil WHERE id = n OR numero = 'K22-' || n)
     ORDER BY n DESC LIMIT 1
     RETURNING id`,
    [tipoAtsId, baseFixtureId],
  );
  movilFixtureId = movilResp.rows[0]?.id ?? 0;
  if (!movilFixtureId) throw new Error("No quedan identificadores para el móvil sintético KIN-022.");

  const solicitudResp = await db.query<{ id: string }>(
    `INSERT INTO public.solicitud_traslado
       (recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id,
        destino_solicitado_id, tipo_movil_req_id, estado, programada_para, observaciones, creada_en)
     VALUES ($1,
             (SELECT id FROM public.via_ingreso ORDER BY id LIMIT 1),
             $2,
             (SELECT id FROM public.clave_traslado WHERE vigente AND requiere_cama ORDER BY id LIMIT 1),
             (SELECT id FROM public.servicio ORDER BY id LIMIT 1),
             $3,
             (SELECT id FROM public.recinto WHERE vigente ORDER BY id LIMIT 1),
             (SELECT id FROM public.tipo_movil
               WHERE dotacion_minima::integer <= 2 AND public.nivel_tipo_movil(codigo) IS NOT NULL
               ORDER BY public.nivel_tipo_movil(codigo), id LIMIT 1),
             'programada',
             $4,
             'Solicitud sintética KIN-022',
             $1)
     RETURNING id`,
    [EVENTO_CAMA_CONFIRMADA, cuentas.operadora!.id, pacienteId, FECHA_FIJA],
  );
  solicitudId = solicitudResp.rows[0]?.id ?? "";

  await db.query(
    `INSERT INTO public.evento
       (id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo,
        actor_id, origen, ocurrido_en, recibido_en)
     VALUES ($1, 'solicitud_traslado', $1, 'cama_confirmada',
             'en_gestion_cama', 'programada', $2, 'web', $3, $3)`,
    [solicitudId, cuentas.operadora!.id, EVENTO_CAMA_CONFIRMADA],
  );

  const contextoOperadora = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  try {
    const paginaOperadora = await contextoOperadora.newPage();
    await iniciarSesion(paginaOperadora, cuentas.operadora!.correo, cuentas.operadora!.clave);
    const origen = new URL(paginaOperadora.url()).origin;

    const respMoviles = await paginaOperadora.request.get(
      `/api/solicitudes/despacho/moviles?solicitudId=${solicitudId}`,
    );
    expect(respMoviles.status()).toBe(200);
    const { moviles } = (await respMoviles.json()) as { moviles: { movilId: number }[] };
    expect(moviles.map((movil) => movil.movilId)).toContain(movilFixtureId);

    const respDespacho = await paginaOperadora.request.post("/api/solicitudes/despacho", {
      headers: { Origin: origen },
      data: {
        solicitudId,
        movilId: movilFixtureId,
        tripulacion: [
          { usuarioId: cuentas.tripulacion!.id, funcion: "tango" },
          { usuarioId: cuentas.tripulacion_charly!.id, funcion: "charly" },
        ],
      },
    });
    expect(respDespacho.status()).toBe(201);
    const { atencion } = (await respDespacho.json()) as { atencion: { id: string; numeroFat: number } };
    atencionId = atencion.id;
    numeroFat = atencion.numeroFat;
  } finally {
    await contextoOperadora.close();
  }
});

test.afterAll(async () => {
  if (atencionId) {
    await db.query("DELETE FROM public.hito_atencion WHERE atencion_id = $1", [atencionId]);
    await db.query("DELETE FROM public.tripulante_atencion WHERE atencion_id = $1", [atencionId]);
    await db.query("DELETE FROM public.atencion_traslado WHERE id = $1", [atencionId]);
  }
  if (movilFixtureId) {
    await db.query("DELETE FROM public.movil WHERE id = $1", [movilFixtureId]);
  }
  if (baseFixtureId) {
    await db.query("DELETE FROM public.base WHERE id = $1", [baseFixtureId]);
  }
  if (solicitudId) {
    await db.query("DELETE FROM public.solicitud_traslado WHERE id = $1", [solicitudId]);
  }
  if (pacienteId) {
    await db.query("DELETE FROM public.paciente WHERE id = $1", [pacienteId]);
  }
  await db.end();
});

for (const endpoint of API_ENDPOINTS) {
  if ("allowedRoles" in endpoint) {
    roleMatrix(
      endpoint,
      ROLES.filter((role) => !endpoint.allowedRoles.includes(role)),
    );
  } else if (endpoint.auth === "public") {
    test(`${endpoint.method} ${endpoint.route} responde sin sesión`, async ({ request }) => {
      const respuesta = await request.get(endpoint.path(), { maxRedirects: 0 });
      expect(respuesta.status()).toBe(200);
      expect(await respuesta.json()).toEqual({ estado: "ok", componentes: { base: "ok", auth: "ok" } });
    });
  } else {
    for (const [caso, headers] of [
      ["sin cabecera Authorization", {}],
      ["con secreto incorrecto", { Authorization: "Bearer deliberately-invalid-e2e-cron-secret" }],
    ] as const) {
      test(`${endpoint.method} ${endpoint.route} deniega ${caso}`, async ({ request }) => {
        const respuesta = await request.get(endpoint.path(), { headers, maxRedirects: 0 });
        expect(respuesta.status()).toBe(401);
        expect(await respuesta.json()).toEqual({ error: "cron_no_autorizado" });
      });
    }
  }
}

test("fixture reproduce el estado que deja despachar_solicitud", async () => {
  const { rows } = await db.query<{
    solicitud_estado: string;
    atencion_estado: string;
    movil_estado: string;
    funciones: string[] | null;
    hitos: string[] | null;
    eventos_atencion: string[] | null;
    eventos_solicitud: string[] | null;
    hitos_con_evento: number;
  }>(
    `SELECT s.estado AS solicitud_estado,
            a.estado AS atencion_estado,
            m.estado AS movil_estado,
            (SELECT array_agg(t.funcion ORDER BY t.funcion)
               FROM public.tripulante_atencion t WHERE t.atencion_id = a.id) AS funciones,
            (SELECT array_agg(th.codigo ORDER BY th.orden)
               FROM public.hito_atencion h JOIN public.tipo_hito th ON th.id = h.tipo_hito_id
              WHERE h.atencion_id = a.id) AS hitos,
            (SELECT array_agg(e.tipo ORDER BY e.ocurrido_en)
               FROM public.evento e WHERE e.agregado = 'atencion' AND e.agregado_id = a.id) AS eventos_atencion,
            (SELECT array_agg(e.tipo || ':' || e.estado_anterior || '>' || e.estado_nuevo ORDER BY e.ocurrido_en)
               FROM public.evento e
              WHERE e.agregado = 'solicitud_traslado' AND e.agregado_id = s.id) AS eventos_solicitud,
            (SELECT count(*)::int
               FROM public.hito_atencion h JOIN public.evento e ON e.id = h.evento_id
              WHERE h.atencion_id = a.id AND e.tipo = 'hito_despacho') AS hitos_con_evento
     FROM public.solicitud_traslado s
     JOIN public.atencion_traslado a ON a.solicitud_id = s.id
     JOIN public.movil m ON m.id = a.movil_id
     WHERE s.id = $1`,
    [solicitudId],
  );

  expect(rows).toHaveLength(1);
  const fixture = rows[0]!;
  expect(fixture.solicitud_estado).toBe("despachada");
  expect(fixture.atencion_estado).toBe("despachada");
  expect(fixture.movil_estado).toBe("despachado");
  expect(fixture.funciones).toEqual(["charly", "tango"]);
  expect(fixture.hitos).toEqual(["despacho"]);
  expect(fixture.eventos_atencion).toEqual(["hito_despacho"]);
  expect(fixture.eventos_solicitud).toEqual([
    "cama_confirmada:en_gestion_cama>programada",
    "asignar_movil:programada>despachada",
  ]);
  expect(fixture.hitos_con_evento).toBe(1);
});

test("configura emulación móvil en el proyecto movil y escritorio en chromium", async ({
  page,
  isMobile,
  hasTouch,
}, testInfo) => {
  await page.goto("/login");
  if (testInfo.project.name === "movil") {
    expect(isMobile).toBe(true);
    expect(hasTouch).toBe(true);
    expect(page.viewportSize()).toEqual(devices["Pixel 5"].viewport);
  } else {
    expect(testInfo.project.name).toBe("chromium");
    expect(isMobile).toBe(false);
    expect(hasTouch).toBe(false);
  }
});

test("sin sesión redirige vistas privadas a /login y rechaza /api con 401", { tag: "@critical" }, async ({ page }) => {
  const eventosAntes = await snapshotEventosFixture();

  for (const ruta of ["/consola", "/consola/solicitudes", "/admin", "/admin/auditoria", "/pwa/atenciones"]) {
    await page.goto(ruta);
    await expect(page).toHaveURL(/\/login$/);
  }

  const respuestaBandeja = await page.request.get("/api/bandeja");
  expect(respuestaBandeja.status()).toBe(401);
  expect(await respuestaBandeja.json()).toEqual({ error: "sesion_requerida" });
  await verificarEventosSinCambios(eventosAntes);
});

test("operadora: accede a bandeja, alta, detalle e historial; se le niegan cama, admin y PWA", async ({
  page,
}, testInfo) => {
  const cuenta = cuentas.operadora!;
  const eventosAntes = await snapshotEventosFixture();
  await iniciarSesion(page, cuenta.correo, cuenta.clave);

  await expect(page).toHaveURL(/\/consola\/solicitudes$/);
  await expect(page.getByRole("heading", { name: "Bandeja de solicitudes" })).toBeVisible();
  await expectSinViolacionesAxe(page);
  await page.screenshot({
    path: join(CAPTURAS, `kin022-operadora-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.goto("/consola/solicitudes/nueva");
  await expect(page.getByRole("heading", { name: "Nueva solicitud de traslado" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrar solicitud" })).toBeVisible();

  await page.goto(`/consola/solicitudes/${solicitudId}`);
  await expect(page.getByRole("region", { name: "Datos de la solicitud" })).toBeVisible();

  const respUuidInvalido = await page.goto(`/consola/solicitudes/${RUTA_UUID_INVALIDO}`);
  expect(respUuidInvalido?.status()).toBe(404);
  await expect(page.getByText("No se encontró la solicitud.")).toBeVisible();

  const respHistorial = await page.goto(`/consola/historial/${solicitudId}`);
  expect(respHistorial?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Historial de la solicitud" })).toBeVisible();

  await page.goto("/consola/cama");
  await expect(page.getByText("Esta pantalla es para la gestión de camas.")).toBeVisible();

  await page.goto(`/consola/cama/${solicitudId}`);
  await expect(page.getByText("Esta pantalla es para la gestión de camas.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Datos de la solicitud" })).toHaveCount(0);

  await verificarRedireccionDenegada({
    page,
    usuarioId: cuenta.id,
    rutaProhibida: "/admin",
    patronDestino: /\/consola\/solicitudes$/,
  });
  await verificarRedireccionDenegada({
    page,
    usuarioId: cuenta.id,
    rutaProhibida: "/pwa/atenciones",
    patronDestino: /\/consola\/solicitudes$/,
  });

  await verificarEventosSinCambios(eventosAntes);
});

test("gestor_cama: accede a cama, bandeja e historial; se le niegan alta, evaluación, admin y PWA", async ({
  page,
}, testInfo) => {
  const cuenta = cuentas.gestor_cama!;
  const eventosAntes = await snapshotEventosFixture();
  await iniciarSesion(page, cuenta.correo, cuenta.clave);

  await expect(page).toHaveURL(/\/consola\/cama$/);
  await expect(page.getByRole("heading", { name: "Gestión de cama" })).toBeVisible();
  await expectSinViolacionesAxe(page);
  await page.screenshot({
    path: join(CAPTURAS, `kin022-gestor-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.goto(`/consola/cama/${solicitudId}`);
  await expect(page.getByRole("heading", { name: "Detalle de gestión de cama" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Intentos de gestión" })).toBeVisible();

  const respCamaInvalida = await page.goto(`/consola/cama/${RUTA_UUID_INVALIDO}`);
  expect(respCamaInvalida?.status()).toBe(404);

  await page.goto("/consola/solicitudes");
  await expect(page.getByRole("heading", { name: "Bandeja de solicitudes" })).toBeVisible();

  const respHistorial = await page.goto(`/consola/historial/${solicitudId}`);
  expect(respHistorial?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Historial de la solicitud" })).toBeVisible();

  await page.goto("/consola/solicitudes/nueva");
  await expect(page.getByText("Solo la operadora puede registrar solicitudes.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrar solicitud" })).toHaveCount(0);

  await page.goto(`/consola/solicitudes/${solicitudId}`);
  await expect(page.getByText("Esta pantalla es para la operadora de solicitudes.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Datos de la solicitud" })).toHaveCount(0);

  await verificarRedireccionDenegada({
    page,
    usuarioId: cuenta.id,
    rutaProhibida: "/admin",
    patronDestino: /\/consola\/cama$/,
  });
  await verificarRedireccionDenegada({
    page,
    usuarioId: cuenta.id,
    rutaProhibida: "/pwa/atenciones",
    patronDestino: /\/consola\/cama$/,
  });

  await verificarEventosSinCambios(eventosAntes);
});

test("tripulacion: accede solo a su FAT asignada; se le niegan consola, admin y FAT ajena", async ({
  page,
  browser,
}, testInfo) => {
  const cuenta = cuentas.tripulacion!;
  const cuentaAjena = cuentas.tripulacion_ajena!;
  const eventosAntes = await snapshotEventosFixture();
  await iniciarSesion(page, cuenta.correo, cuenta.clave);

  await expect(page).toHaveURL(/\/pwa\/atenciones$/);
  await expect(page.getByRole("heading", { name: "Atenciones asignadas" })).toBeVisible();
  await expect(page.locator(`a[href="/pwa/atenciones/${atencionId}"]`)).toBeVisible();
  if (testInfo.project.name === "movil") await assertMobileTargets(page);
  await expectSinViolacionesAxe(page);
  await page.screenshot({
    path: join(CAPTURAS, `kin022-tripulacion-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.goto(`/pwa/atenciones/${atencionId}`);
  await expect(page.getByRole("heading", { name: `FAT N.º ${numeroFat}` })).toBeVisible();
  await expect(page.getByText(CODIGO_PACIENTE)).toBeVisible();
  if (testInfo.project.name === "movil") await assertMobileTargets(page);

  const respUuidInvalido = await page.goto(`/pwa/atenciones/${RUTA_UUID_INVALIDO}`);
  expect(respUuidInvalido?.status()).toBe(404);
  await expect(page.getByText("No se encontró la atención asignada.")).toBeVisible();

  for (const rutaConsola of [
    "/admin",
    "/consola",
    "/consola/solicitudes",
    "/consola/solicitudes/nueva",
    "/consola/cama",
    `/consola/historial/${solicitudId}`,
  ]) {
    await verificarRedireccionDenegada({
      page,
      usuarioId: cuenta.id,
      rutaProhibida: rutaConsola,
      patronDestino: /\/pwa\/atenciones$/,
    });
  }

  const contextoAjeno = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const paginaAjena = await contextoAjeno.newPage();
    await iniciarSesion(paginaAjena, cuentaAjena.correo, cuentaAjena.clave);
    const respFatAjena = await paginaAjena.goto(`/pwa/atenciones/${atencionId}`);
    expect(respFatAjena?.status()).toBe(404);
    await expect(paginaAjena.getByText("No se encontró la atención asignada.")).toBeVisible();
    await expect(paginaAjena.getByText(CODIGO_PACIENTE)).toHaveCount(0);
  } finally {
    await contextoAjeno.close();
  }

  await verificarEventosSinCambios(eventosAntes);
});

test("jefatura: consulta bandeja e historial en solo lectura; se le niegan escrituras, admin y PWA", async ({
  page,
}, testInfo) => {
  const cuenta = cuentas.jefatura!;
  const eventosAntes = await snapshotEventosFixture();
  await iniciarSesion(page, cuenta.correo, cuenta.clave);

  await expect(page).toHaveURL(/\/consola\/indicadores$/);
  await expect(page.getByRole("heading", { name: /Indicadores de gestión/i })).toBeVisible();
  await expectSinViolacionesAxe(page);
  await page.screenshot({
    path: join(CAPTURAS, `kin022-jefatura-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.goto("/consola/solicitudes");
  await expect(page.getByRole("heading", { name: "Bandeja de solicitudes" })).toBeVisible();
  await expect(
    page.getByText("Su rol es de solo lectura: puede consultar y filtrar, no ejecutar acciones."),
  ).toBeVisible();

  const respHistorial = await page.goto(`/consola/historial/${solicitudId}`);
  expect(respHistorial?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Historial de la solicitud" })).toBeVisible();

  const respHistorialInvalido = await page.goto(`/consola/historial/${RUTA_UUID_INVALIDO}`);
  expect(respHistorialInvalido?.status()).toBe(404);

  await page.goto("/consola/solicitudes/nueva");
  await expect(page.getByText("Solo la operadora puede registrar solicitudes.")).toBeVisible();

  await page.goto(`/consola/solicitudes/${solicitudId}`);
  await expect(page.getByText("Esta pantalla es para la operadora de solicitudes.")).toBeVisible();

  await page.goto("/consola/cama");
  await expect(page.getByText("Esta pantalla es para la gestión de camas.")).toBeVisible();

  await page.goto("/consola/exportacion");
  await expect(page.getByRole("heading", { name: "Exportación estadística" })).toBeVisible();

  await verificarRedireccionDenegada({
    page,
    usuarioId: cuenta.id,
    rutaProhibida: "/admin",
    patronDestino: /\/consola\/indicadores$/,
  });
  await verificarRedireccionDenegada({
    page,
    usuarioId: cuenta.id,
    rutaProhibida: "/pwa/atenciones",
    patronDestino: /\/consola\/indicadores$/,
  });

  await verificarEventosSinCambios(eventosAntes);
});

test("auditor: consulta bandeja e historial en solo lectura; se le niegan escrituras, admin y PWA", async ({
  page,
}, testInfo) => {
  const cuenta = cuentas.auditor!;
  const eventosAntes = await snapshotEventosFixture();
  await iniciarSesion(page, cuenta.correo, cuenta.clave);

  await expect(page).toHaveURL(/\/consola$/);
  await expect(page.getByRole("heading", { name: "Coordinación de traslados" })).toBeVisible();
  await expectSinViolacionesAxe(page);
  await page.screenshot({
    path: join(CAPTURAS, `kin022-auditor-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.goto("/consola/solicitudes");
  await expect(page.getByRole("heading", { name: "Bandeja de solicitudes" })).toBeVisible();
  await expect(
    page.getByText("Su rol es de solo lectura: puede consultar y filtrar, no ejecutar acciones."),
  ).toBeVisible();

  const respHistorial = await page.goto(`/consola/historial/${solicitudId}`);
  expect(respHistorial?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Historial de la solicitud" })).toBeVisible();

  await page.goto("/consola/solicitudes/nueva");
  await expect(page.getByText("Solo la operadora puede registrar solicitudes.")).toBeVisible();

  await page.goto(`/consola/solicitudes/${solicitudId}`);
  await expect(page.getByText("Esta pantalla es para la operadora de solicitudes.")).toBeVisible();

  await page.goto("/consola/cama");
  await expect(page.getByText("Esta pantalla es para la gestión de camas.")).toBeVisible();

  await verificarRedireccionDenegada({
    page,
    usuarioId: cuenta.id,
    rutaProhibida: "/admin",
    patronDestino: /\/consola$/,
  });
  await verificarRedireccionDenegada({
    page,
    usuarioId: cuenta.id,
    rutaProhibida: "/pwa/atenciones",
    patronDestino: /\/consola$/,
  });

  await verificarEventosSinCambios(eventosAntes);
});

test("admin: accede a administración, bandeja e historial; se le niegan vistas operativas y FAT", async ({
  page,
}, testInfo) => {
  const cuenta = cuentas.admin!;
  const eventosAntes = await snapshotEventosFixture();
  await iniciarSesion(page, cuenta.correo, cuenta.clave);

  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Administración" })).toBeVisible();
  await expectSinViolacionesAxe(page);
  await page.screenshot({
    path: join(CAPTURAS, `kin022-admin-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.goto("/admin/usuarios");
  await expect(page.getByRole("heading", { name: "Usuarios" })).toBeVisible();

  await page.goto("/admin/catalogos");
  await expect(page.getByRole("heading", { name: "Catálogos" })).toBeVisible();

  await page.goto("/consola/solicitudes");
  await expect(page.getByRole("heading", { name: "Bandeja de solicitudes" })).toBeVisible();
  await expect(
    page.getByText("Su rol es de solo lectura: puede consultar y filtrar, no ejecutar acciones."),
  ).toBeVisible();

  const respHistorial = await page.goto(`/consola/historial/${solicitudId}`);
  expect(respHistorial?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Historial de la solicitud" })).toBeVisible();

  await page.goto("/consola/solicitudes/nueva");
  await expect(page.getByText("Solo la operadora puede registrar solicitudes.")).toBeVisible();

  await page.goto(`/consola/solicitudes/${solicitudId}`);
  await expect(page.getByText("Esta pantalla es para la operadora de solicitudes.")).toBeVisible();

  await page.goto("/consola/cama");
  await expect(page.getByText("Esta pantalla es para la gestión de camas.")).toBeVisible();

  await page.goto("/pwa/atenciones");
  await expect(
    page.getByText("Esta pantalla está disponible para la tripulación asignada."),
  ).toBeVisible();

  await page.goto(`/pwa/atenciones/${atencionId}`);
  await expect(
    page.getByText("Esta pantalla está disponible para la tripulación asignada."),
  ).toBeVisible();
  await expect(page.getByText(CODIGO_PACIENTE)).toHaveCount(0);

  await verificarEventosSinCambios(eventosAntes);
});

const LANDING_PATH_BY_ROLE: Record<Role, string> = {
  operadora: "/consola/solicitudes",
  gestor_cama: "/consola/cama",
  tripulacion: "/pwa/atenciones",
  jefatura: "/consola/indicadores",
  auditor: "/consola",
  admin: "/admin",
};

const iniciarSesionMatriz = async (page: Page, role: Role, cuenta: UsuarioSintetico): Promise<void> => {
  if (role === "admin") {
    await iniciarSesion(page, cuenta.correo, cuenta.clave);
    return;
  }

  // La matriz prueba RBAC; usar JSON evita que una navegación POST interrumpible vuelva inestable la sesión.
  await page.goto("/login");
  const respuesta = await page.request.post("/api/auth/login", {
    headers: { Origin: new URL(page.url()).origin },
    data: { email: cuenta.correo, password: cuenta.clave },
  });
  expect(respuesta.status()).toBe(200);
  const resultado = await respuesta.json() as { ok?: boolean; redirectUrl?: string };
  expect(resultado.ok).toBe(true);
  expect(resultado.redirectUrl).toBeTruthy();
  const respuestaDestino = await page.goto(resultado.redirectUrl!);
  expect(respuestaDestino?.status()).toBe(200);
};

const AVISO_OPERADORA = "Esta pantalla es para la operadora de solicitudes.";
const AVISO_ALTA = "Solo la operadora puede registrar solicitudes.";
const AVISO_CAMA = "Esta pantalla es para la gestión de camas.";
const AVISO_TRIPULACION = "Esta pantalla está disponible para la tripulación asignada.";

type Denegacion = { tipo: "redireccion" } | { tipo: "aviso"; texto: string };

interface VistaProtegida {
  route: string;
  path: () => string;
  denegaciones: Partial<Record<Role, Denegacion>>;
}

const REDIRECCION: Denegacion = { tipo: "redireccion" };
const soloRedireccion = (roles: readonly Role[]): Partial<Record<Role, Denegacion>> =>
  Object.fromEntries(roles.map((role) => [role, REDIRECCION] as const));
const conAviso = (roles: readonly Role[], texto: string): Partial<Record<Role, Denegacion>> =>
  Object.fromEntries(roles.map((role) => [role, { tipo: "aviso", texto }] as const));

const NO_ADMIN: readonly Role[] = ["operadora", "gestor_cama", "tripulacion", "jefatura", "auditor"];
const CONSOLA_SIN_PWA: readonly Role[] = ["operadora", "gestor_cama", "jefatura", "auditor"];

const VISTAS_PROTEGIDAS: readonly VistaProtegida[] = [
  { route: "/admin", path: () => "/admin", denegaciones: soloRedireccion(NO_ADMIN) },
  { route: "/admin/usuarios", path: () => "/admin/usuarios", denegaciones: soloRedireccion(NO_ADMIN) },
  { route: "/admin/usuarios/nueva", path: () => "/admin/usuarios/nueva", denegaciones: soloRedireccion(NO_ADMIN) },
  {
    route: "/admin/usuarios/{id}/restablecer-clave",
    path: () => `/admin/usuarios/${cuentas.operadora!.id}/restablecer-clave`,
    denegaciones: soloRedireccion(NO_ADMIN),
  },
  { route: "/admin/catalogos", path: () => "/admin/catalogos", denegaciones: soloRedireccion(NO_ADMIN) },
  {
    route: "/admin/auditoria",
    path: () => "/admin/auditoria",
    denegaciones: soloRedireccion(ROLES.filter((role) => !ROLES_AUDITORIA.includes(role))),
  },
  { route: "/consola", path: () => "/consola", denegaciones: soloRedireccion(["tripulacion"]) },
  {
    route: "/consola/indicadores",
    path: () => "/consola/indicadores",
    denegaciones: soloRedireccion(["operadora", "gestor_cama", "tripulacion", "auditor", "admin"]),
  },
  { route: "/consola/solicitudes", path: () => "/consola/solicitudes", denegaciones: soloRedireccion(["tripulacion"]) },
  {
    route: "/consola/solicitudes/nueva",
    path: () => "/consola/solicitudes/nueva",
    denegaciones: {
      ...soloRedireccion(["tripulacion"]),
      ...conAviso(["gestor_cama", "jefatura", "auditor", "admin"], AVISO_ALTA),
    },
  },
  {
    route: "/consola/solicitudes/{id}",
    path: () => `/consola/solicitudes/${solicitudId}`,
    denegaciones: {
      ...soloRedireccion(["tripulacion"]),
      ...conAviso(["gestor_cama", "jefatura", "auditor", "admin"], AVISO_OPERADORA),
    },
  },
  {
    route: "/consola/cama",
    path: () => "/consola/cama",
    denegaciones: {
      ...soloRedireccion(["tripulacion"]),
      ...conAviso(["operadora", "jefatura", "auditor", "admin"], AVISO_CAMA),
    },
  },
  {
    route: "/consola/cama/{id}",
    path: () => `/consola/cama/${solicitudId}`,
    denegaciones: {
      ...soloRedireccion(["tripulacion"]),
      ...conAviso(["operadora", "jefatura", "auditor", "admin"], AVISO_CAMA),
    },
  },
  {
    route: "/consola/historial/{id}",
    path: () => `/consola/historial/${solicitudId}`,
    denegaciones: soloRedireccion(["tripulacion"]),
  },
  {
    // KIN-027 (CU-12): el middleware niega solo a tripulación; la guarda de la página (403 + aviso, sin
    // auditar) excluye a operadora y gestor_cama (src/lib/exportacion/roles.ts: puedeAccederExportacion).
    route: "/consola/exportacion",
    path: () => "/consola/exportacion",
    denegaciones: {
      ...soloRedireccion(["tripulacion"]),
      ...conAviso(
        ["operadora", "gestor_cama"],
        "Esta pantalla está disponible para jefatura, administración y auditoría.",
      ),
    },
  },
  { route: "/pwa", path: () => "/pwa", denegaciones: soloRedireccion(CONSOLA_SIN_PWA) },
  {
    route: "/pwa/atenciones",
    path: () => "/pwa/atenciones",
    denegaciones: { ...soloRedireccion(CONSOLA_SIN_PWA), ...conAviso(["admin"], AVISO_TRIPULACION) },
  },
  {
    route: "/pwa/atenciones/{id}",
    path: () => `/pwa/atenciones/${atencionId}`,
    denegaciones: { ...soloRedireccion(CONSOLA_SIN_PWA), ...conAviso(["admin"], AVISO_TRIPULACION) },
  },
  {
    route: "/pwa/atencion/{id}",
    path: () => `/pwa/atencion/${atencionId}`,
    denegaciones: { ...soloRedireccion(CONSOLA_SIN_PWA), ...conAviso(["admin"], AVISO_TRIPULACION) },
  },
];

const RAIZ_PAGINAS = join(process.cwd(), "src", "pages");

const listarArchivos = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entrada) =>
    entrada.isDirectory() ? listarArchivos(join(dir, entrada.name)) : [join(dir, entrada.name)],
  );

const patronRuta = (archivo: string, extension: string): string =>
  `/${relative(RAIZ_PAGINAS, archivo).replace(/\\/g, "/")}`
    .replace(new RegExp(`\\${extension}$`), "")
    .replace(/\/index$/, "")
    .replace(/\[([^\]]+)\]/g, "{$1}");

// src/middleware.ts: el fallback offline es público por diseño, sin datos de usuario ni rol que negar.
const VISTAS_SIN_ROL = new Set(["/pwa/sin-conexion"]);

const inventarioVistas = (): string[] =>
  ["admin", "consola", "pwa"]
    .flatMap((carpeta) => listarArchivos(join(RAIZ_PAGINAS, carpeta)))
    .filter((archivo) => archivo.endsWith(".astro"))
    .map((archivo) => patronRuta(archivo, ".astro"))
    .filter((ruta) => !VISTAS_SIN_ROL.has(ruta))
    .sort();

const RAIZ_API = join(RAIZ_PAGINAS, "api");
const METODOS_HTTP = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
// Los endpoints de autenticación quedan fuera de esta matriz. Salud y cron tienen filas propias sin sesión.
const API_SIN_ROL = new Set([
  "POST /api/auth/login",
  // Recuperación pública o vinculada a su sello de un solo uso, sin rol de negocio.
  "POST /api/auth/recuperar-clave",
  "GET /api/auth/logout",
  "POST /api/auth/logout",
  "GET /api/auth/token",
  "POST /api/cuenta/recuperacion",
  // Segundo factor (ASVS V4.3.1): sesión sin rol de negocio; cada endpoint exige su propio AAL en el middleware.
  "POST /api/auth/mfa/alta",
  "POST /api/auth/mfa/confirmar-alta",
  "POST /api/auth/mfa/baja",
  "POST /api/auth/mfa/verificar",
]);

const inventarioApi = (): string[] =>
  listarArchivos(RAIZ_API)
    .filter((archivo) => archivo.endsWith(".ts") && !archivo.endsWith(".test.ts"))
    .flatMap((archivo) => {
      const fuente = readFileSync(archivo, "utf8");
      const ruta = patronRuta(archivo, ".ts");
      return METODOS_HTTP.filter((metodo) =>
        new RegExp(`export\\s+(const|async\\s+function|function)\\s+${metodo}\\b`).test(fuente),
      ).map((metodo) => `${metodo} ${ruta}`);
    })
    .filter((clave) => !API_SIN_ROL.has(clave))
    .sort();

test("la matriz API cubre el inventario de src/pages/api", () => {
  expect(API_ENDPOINTS.map((endpoint) => `${endpoint.method} ${endpoint.route}`).sort()).toEqual(inventarioApi());
});

test("cada vista protegida de src/pages tiene al menos una denegación por rol", () => {
  expect(VISTAS_PROTEGIDAS.map((vista) => vista.route).sort()).toEqual(inventarioVistas());
  for (const vista of VISTAS_PROTEGIDAS) {
    expect(Object.keys(vista.denegaciones).length, vista.route).toBeGreaterThan(0);
  }
});

const verificarAvisoDenegado = async (opciones: {
  page: Page;
  usuarioId: string;
  ruta: string;
  texto: string;
}): Promise<void> => {
  const { page, usuarioId, ruta, texto } = opciones;
  const antes = await contarDenegaciones(usuarioId, ruta);
  await page.goto(ruta);
  expect(new URL(page.url()).pathname).toBe(ruta);
  await expect(page.getByText(texto)).toBeVisible();
  await expect(page.getByText(CODIGO_PACIENTE)).toHaveCount(0);
  // La guarda vive en la página: no pasa por el middleware y no audita.
  expect(await contarDenegaciones(usuarioId, ruta)).toBe(antes);
};

for (const role of ROLES_AUDITORIA) {
  test(`vista /admin/auditoria permite ${role}`, async ({ page }) => {
    const cuenta = cuentas[role]!;
    await iniciarSesion(page, cuenta.correo, cuenta.clave);

    const respuesta = await page.goto("/admin/auditoria");
    expect(respuesta?.status()).toBe(200);
    await expect(page).toHaveURL(/\/admin\/auditoria$/);
    await expect(page.getByRole("heading", { name: "Registros de acceso" })).toBeVisible();
  });
}

for (const vista of VISTAS_PROTEGIDAS) {
  for (const [role, denegacion] of Object.entries(vista.denegaciones) as [Role, Denegacion][]) {
    test(`vista ${vista.route} deniega ${role}`, async ({ page }) => {
      const cuenta = cuentas[role]!;
      const eventosAntes = await snapshotEventosFixture();
      await iniciarSesionMatriz(page, role, cuenta);
      if (denegacion.tipo === "redireccion") {
        await verificarRedireccionDenegada({
          page,
          usuarioId: cuenta.id,
          rutaProhibida: vista.path(),
          patronDestino: new RegExp(`${LANDING_PATH_BY_ROLE[role]}$`),
        });
        // tripulacion aterriza en /pwa/atenciones, que lista su atención asignada (pacienteCodigo incluido).
        if (LANDING_PATH_BY_ROLE[role] !== "/pwa/atenciones") {
          await expect(page.getByText(CODIGO_PACIENTE)).toHaveCount(0);
        }
      } else {
        await verificarAvisoDenegado({ page, usuarioId: cuenta.id, ruta: vista.path(), texto: denegacion.texto });
      }
      await verificarEventosSinCambios(eventosAntes);
    });
  }
}

for (const role of ROLES) {
  test(`PWA aterriza ${role} en su vista y restringe la FAT`, async ({ page }) => {
    const cuenta = cuentas[role]!;
    await iniciarSesion(page, cuenta.correo, cuenta.clave);

    const deniegaPwa = (CONSOLA_SIN_PWA as readonly Role[]).includes(role);
    const denegacionesAntes = await contarDenegaciones(cuenta.id, "/pwa");
    await page.goto("/pwa");
    expect(new URL(page.url()).pathname).toBe(LANDING_PATH_BY_ROLE[role]);
    expect(await contarDenegaciones(cuenta.id, "/pwa")).toBe(denegacionesAntes + (deniegaPwa ? 1 : 0));

    const respuestaFat = await page.goto(`/pwa/atenciones/${atencionId}`);
    if (role === "tripulacion") {
      expect(respuestaFat?.status()).toBe(200);
      await expect(page.getByRole("heading", { name: `FAT N.º ${numeroFat}` })).toBeVisible();
      await expect(page.getByText(CODIGO_PACIENTE)).toBeVisible();
      return;
    }

    if (role === "admin") {
      expect(new URL(page.url()).pathname).toBe(`/pwa/atenciones/${atencionId}`);
      await expect(
        page.getByText("Esta pantalla está disponible para la tripulación asignada."),
      ).toBeVisible();
    } else {
      expect(new URL(page.url()).pathname).toBe(LANDING_PATH_BY_ROLE[role]);
    }
    await expect(page.getByText(CODIGO_PACIENTE)).toHaveCount(0);
  });

  test(`logout cierra la sesión de ${role}`, async ({ page }) => {
    const cuenta = cuentas[role]!;
    await iniciarSesion(page, cuenta.correo, cuenta.clave);

    await page.goto("/logout");
    await expect(page.getByRole("heading", { name: "Cerrar sesión" })).toBeVisible();
    await page.getByRole("button", { name: "Cancelar" }).click();
    // El formulario «Cancelar» es GET sin campos: el navegador agrega «?» a la URL.
    await expect.poll(() => new URL(page.url()).pathname).toBe(LANDING_PATH_BY_ROLE[role]);

    await page.goto("/logout");
    await expect(page.getByTestId("logout-aviso")).toBeVisible();
    await page.getByTestId("logout-confirmar").click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/pwa");
    await expect(page).toHaveURL(/\/login$/);
    const respuestaBandeja = await page.request.get("/api/bandeja");
    expect(respuestaBandeja.status()).toBe(401);
    expect(await respuestaBandeja.json()).toEqual({ error: "sesion_requerida" });
  });
}
