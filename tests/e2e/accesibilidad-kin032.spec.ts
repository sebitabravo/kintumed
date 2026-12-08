// KIN-032 (#38, RNF-07/RNF-16): accesibilidad WCAG 2.2 AA con axe-core, contraste >= 4.5:1,
// foco visible, navegación por teclado, objetivos >= 44x44 px y reflujo a 360 px sin scroll horizontal
// en todas las páginas de src/pages/. Datos sintéticos (PAC-900032*); `asegurarUsuarioSintetico` usa
// `randomUUID` solo para aislar correos y claves de cada corrida, nunca como valor esperado.
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import {
  expectFocoVisibleYTeclado,
  expectObjetivosTactiles,
  expectSinScrollHorizontal,
  expectSinViolacionesAxe,
} from "./_accesibilidad";
import { asegurarUsuarioSintetico, iniciarSesion, type UsuarioSintetico } from "./_sesion";

const FECHA_FIJA = "2099-11-20T12:00:00.000Z";
const EVENTO_CAMA_CONFIRMADA = "2026-10-28T12:00:00.000Z";
const PREFIJO_PACIENTE = "PAC-900032";
const RUTA_UUID_INVALIDO = "no-es-un-uuid";

let db: pg.Client;
const cuentas: Record<string, UsuarioSintetico> = {};
const pacienteIds: string[] = [];
let solicitudRegistradaId = "";
let solicitudCamaId = "";
let solicitudDespachadaId = "";
let atencionId = "";
let baseFixtureId = 0;
let movilFixtureId = 0;

const RAIZ_PAGINAS = join(process.cwd(), "src", "pages");

const listarPaginasAstro = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const completa = join(dir, entrada.name);
    if (entrada.isDirectory()) return entrada.name === "api" ? [] : listarPaginasAstro(completa);
    return entrada.name.endsWith(".astro") ? [completa] : [];
  });

const patronRutaPagina = (archivo: string): string => {
  const ruta = `/${relative(RAIZ_PAGINAS, archivo).replace(/\\/g, "/")}`
    .replace(/\.astro$/, "")
    .replace(/\/index$/, "")
    .replace(/\[([^\]]+)\]/g, "{$1}");
  return ruta === "" ? "/" : ruta;
};

const auditarPagina = async (page: Page, ruta: string): Promise<void> => {
  await expectSinViolacionesAxe(page);
  await expectSinScrollHorizontal(page, ruta);
  await expectObjetivosTactiles(page, ruta);
  await expectFocoVisibleYTeclado(page, { contexto: ruta });
};

type Rol = "operadora" | "gestor_cama" | "tripulacion" | "jefatura" | "auditor" | "admin";

interface RutaAuditada {
  patron: string;
  rol: Rol | null;
  ruta: () => string;
  encabezado: RegExp | string;
}

const RUTAS_AUDITADAS: readonly RutaAuditada[] = [
  { patron: "/", rol: null, ruta: () => "/", encabezado: "Kintumed" },
  { patron: "/login", rol: null, ruta: () => "/login", encabezado: "Iniciar sesión" },
  {
    patron: "/recuperar-clave",
    rol: null,
    ruta: () => "/recuperar-clave",
    encabezado: "Recuperar contraseña",
  },
  { patron: "/estado", rol: null, ruta: () => "/estado", encabezado: "Estado del servicio" },
  { patron: "/manual", rol: null, ruta: () => "/manual", encabezado: "Manual de usuario de Kintumed" },
  { patron: "/pwa/sin-conexion", rol: null, ruta: () => "/pwa/sin-conexion", encabezado: "Sin conexión" },
  { patron: "/logout", rol: "operadora", ruta: () => "/logout", encabezado: "Cerrar sesión" },
  { patron: "/cuenta", rol: "operadora", ruta: () => "/cuenta", encabezado: "Mi cuenta" },
  { patron: "/cuenta/clave", rol: "operadora", ruta: () => "/cuenta/clave", encabezado: "Cambiar contraseña" },
  { patron: "/cuenta/mfa", rol: "operadora", ruta: () => "/cuenta/mfa", encabezado: "Verificación en dos pasos" },
  { patron: "/admin", rol: "admin", ruta: () => "/admin", encabezado: "Administración" },
  { patron: "/admin/usuarios", rol: "admin", ruta: () => "/admin/usuarios", encabezado: "Usuarios" },
  { patron: "/admin/catalogos", rol: "admin", ruta: () => "/admin/catalogos", encabezado: "Catálogos" },
  {
    patron: "/admin/auditoria",
    rol: "admin",
    ruta: () => "/admin/auditoria",
    encabezado: "Auditoría de accesos",
  },
  { patron: "/consola", rol: "auditor", ruta: () => "/consola", encabezado: "Coordinación de traslados" },
  {
    patron: "/consola/solicitudes",
    rol: "operadora",
    ruta: () => "/consola/solicitudes",
    encabezado: "Bandeja de solicitudes",
  },
  {
    patron: "/consola/solicitudes/nueva",
    rol: "operadora",
    ruta: () => "/consola/solicitudes/nueva",
    encabezado: "Nueva solicitud de traslado",
  },
  {
    patron: "/consola/solicitudes/{id}",
    rol: "operadora",
    ruta: () => `/consola/solicitudes/${solicitudRegistradaId}`,
    encabezado: "Detalle de solicitud",
  },
  {
    patron: "/consola/cama",
    rol: "gestor_cama",
    ruta: () => "/consola/cama",
    encabezado: "Gestión de cama",
  },
  {
    patron: "/consola/cama/{id}",
    rol: "gestor_cama",
    ruta: () => `/consola/cama/${solicitudCamaId}`,
    encabezado: "Detalle de gestión de cama",
  },
  {
    patron: "/consola/historial/{id}",
    rol: "operadora",
    ruta: () => `/consola/historial/${solicitudDespachadaId}`,
    encabezado: "Historial de la solicitud",
  },
  {
    patron: "/consola/indicadores",
    rol: "jefatura",
    ruta: () => "/consola/indicadores",
    encabezado: /Indicadores de gestión/i,
  },
  {
    patron: "/consola/exportacion",
    rol: "jefatura",
    ruta: () => "/consola/exportacion",
    encabezado: "Exportación estadística",
  },
  {
    patron: "/pwa/atenciones",
    rol: "tripulacion",
    ruta: () => "/pwa/atenciones",
    encabezado: "Atenciones asignadas",
  },
  {
    patron: "/pwa/atenciones/{id}",
    rol: "tripulacion",
    ruta: () => `/pwa/atenciones/${atencionId}`,
    encabezado: /FAT N\.º/i,
  },
  {
    patron: "/pwa/atencion/{id}",
    rol: "tripulacion",
    ruta: () => `/pwa/atencion/${atencionId}`,
    encabezado: /FAT N\.º/i,
  },
];

// `/pwa` redirige a la vista inicial del rol (`tripulacion` -> `/pwa/atenciones`, `admin` -> `/admin`).
// `/login/mfa` solo se muestra con el segundo factor pendiente (lo cubre mfa.spec.ts); `/admin/usuarios/nueva` y
// `/admin/usuarios/{id}/restablecer-clave` solo responden a un POST y muestran la clave una vez (clave.spec.ts).
// `/404` y `/500` devuelven estados de error HTTP (la 404 se audita más abajo; la 500 en pruebas de contenedor).
const RUTAS_REDIRECCION = [
  "/pwa",
  "/login/mfa",
  "/admin/usuarios/nueva",
  "/admin/usuarios/{id}/restablecer-clave",
  "/404",
  "/500",
] as const;

test.beforeAll(async ({ browser }, testInfo) => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();

  const atencionesPrevias = `SELECT at.id FROM public.atencion_traslado at
     JOIN public.solicitud_traslado s ON s.id = at.solicitud_id
     JOIN public.paciente p ON p.id = s.paciente_id
     WHERE p.codigo_sintetico LIKE $1`;
  await db.query(
    `UPDATE public.movil SET estado = 'disponible'
     WHERE estado = 'despachado'
       AND id IN (SELECT a.movil_id FROM public.atencion_traslado a WHERE a.id IN (${atencionesPrevias}))`,
    [`${PREFIJO_PACIENTE}%`],
  );
  await db.query(`DELETE FROM public.hito_atencion WHERE atencion_id IN (${atencionesPrevias})`, [
    `${PREFIJO_PACIENTE}%`,
  ]);
  await db.query(`DELETE FROM public.tripulante_atencion WHERE atencion_id IN (${atencionesPrevias})`, [
    `${PREFIJO_PACIENTE}%`,
  ]);
  await db.query(
    `DELETE FROM public.atencion_traslado
     WHERE solicitud_id IN (
       SELECT s.id FROM public.solicitud_traslado s
       JOIN public.paciente p ON p.id = s.paciente_id
       WHERE p.codigo_sintetico LIKE $1
     )`,
    [`${PREFIJO_PACIENTE}%`],
  );
  await db.query(
    `DELETE FROM public.solicitud_traslado
     WHERE paciente_id IN (SELECT id FROM public.paciente WHERE codigo_sintetico LIKE $1)`,
    [`${PREFIJO_PACIENTE}%`],
  );
  await db.query("DELETE FROM public.paciente WHERE codigo_sintetico LIKE $1", [`${PREFIJO_PACIENTE}%`]);
  await db.query("DELETE FROM public.movil WHERE numero LIKE 'K32-%'");
  await db.query("DELETE FROM public.base WHERE codigo LIKE 'B32-%'");

  const definiciones = [
    { clave: "operadora", rol: "operadora", nombre: "Operadora sintética KIN-032" },
    { clave: "gestor_cama", rol: "gestor_cama", nombre: "Gestor sintético KIN-032" },
    { clave: "tripulacion", rol: "tripulacion", nombre: "Tripulación sintética KIN-032" },
    { clave: "tripulacion_charly", rol: "tripulacion", nombre: "Tripulación charly KIN-032" },
    { clave: "jefatura", rol: "jefatura", nombre: "Jefatura sintética KIN-032" },
    { clave: "auditor", rol: "auditor", nombre: "Auditor sintético KIN-032" },
    { clave: "admin", rol: "admin", nombre: "Administrador sintético KIN-032" },
  ] as const;

  for (const item of definiciones) {
    cuentas[item.clave] = await asegurarUsuarioSintetico(db, {
      correo: `${item.clave}.kin032.e2e@kintumed.local`,
      rol: item.rol,
      nombre: item.nombre,
      cargo: "Prueba sintética KIN-032",
    });
  }

  const crearPaciente = async (codigo: string): Promise<string> => {
    const resp = await db.query<{ id: string }>(
      `INSERT INTO public.paciente (codigo_sintetico, es_sintetico, prevision, edad)
       VALUES ($1, TRUE, 'sintética', 42)
       RETURNING id`,
      [codigo],
    );
    const id = resp.rows[0]?.id ?? "";
    pacienteIds.push(id);
    return id;
  };

  const pacRegistrada = await crearPaciente(`${PREFIJO_PACIENTE}1`);
  const pacCama = await crearPaciente(`${PREFIJO_PACIENTE}2`);
  const pacDespachada = await crearPaciente(`${PREFIJO_PACIENTE}3`);

  const baseResp = await db.query<{ id: number }>(
    `INSERT INTO public.base (id, codigo, nombre, vigente)
     SELECT n, 'B32-' || n, 'Base sintética KIN-032 ' || n, true
     FROM generate_series(30999, 30000, -1) n
     WHERE NOT EXISTS (SELECT 1 FROM public.base WHERE id = n OR codigo = 'B32-' || n)
     ORDER BY n DESC LIMIT 1
     RETURNING id`,
  );
  baseFixtureId = baseResp.rows[0]?.id ?? 0;
  if (!baseFixtureId) throw new Error("No quedan identificadores para la base sintética KIN-032.");

  const tipoAtsResp = await db.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'");
  const tipoAtsId = tipoAtsResp.rows[0]?.id;
  if (!tipoAtsId) throw new Error("Falta el tipo de móvil ATS.");

  const movilResp = await db.query<{ id: number }>(
    `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado, vigente)
     SELECT n, 'K32-' || n, $1, $2, 'disponible', true
     FROM generate_series(30999, 30000, -1) n
     WHERE NOT EXISTS (SELECT 1 FROM public.movil WHERE id = n OR numero = 'K32-' || n)
     ORDER BY n DESC LIMIT 1
     RETURNING id`,
    [tipoAtsId, baseFixtureId],
  );
  movilFixtureId = movilResp.rows[0]?.id ?? 0;
  if (!movilFixtureId) throw new Error("No quedan identificadores para el móvil sintético KIN-032.");

  const insertarSolicitud = async (
    pacienteId: string,
    estado: "registrada" | "en_gestion_cama" | "programada",
    programadaPara: string | null,
  ): Promise<string> => {
    const resp = await db.query<{ id: string }>(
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
               $4,
               $5,
               'Solicitud sintética KIN-032',
               $1)
       RETURNING id`,
      [EVENTO_CAMA_CONFIRMADA, cuentas.operadora!.id, pacienteId, estado, programadaPara],
    );
    return resp.rows[0]?.id ?? "";
  };

  solicitudRegistradaId = await insertarSolicitud(pacRegistrada, "registrada", null);
  solicitudCamaId = await insertarSolicitud(pacCama, "en_gestion_cama", null);
  solicitudDespachadaId = await insertarSolicitud(pacDespachada, "programada", FECHA_FIJA);

  await db.query(
    `INSERT INTO public.evento
       (id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo,
        actor_id, origen, ocurrido_en, recibido_en)
     VALUES ($1, 'solicitud_traslado', $1, 'cama_confirmada',
             'en_gestion_cama', 'programada', $2, 'web', $3, $3)`,
    [solicitudDespachadaId, cuentas.operadora!.id, EVENTO_CAMA_CONFIRMADA],
  );

  const contextoOperadora = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  try {
    const paginaOperadora = await contextoOperadora.newPage();
    await iniciarSesion(paginaOperadora, cuentas.operadora!.correo, cuentas.operadora!.clave);
    const origen = new URL(paginaOperadora.url()).origin;
    const respDespacho = await paginaOperadora.request.post("/api/solicitudes/despacho", {
      headers: { Origin: origen },
      data: {
        solicitudId: solicitudDespachadaId,
        movilId: movilFixtureId,
        tripulacion: [
          { usuarioId: cuentas.tripulacion!.id, funcion: "tango" },
          { usuarioId: cuentas.tripulacion_charly!.id, funcion: "charly" },
        ],
      },
    });
    expect(respDespacho.status()).toBe(201);
    const { atencion } = (await respDespacho.json()) as { atencion: { id: string } };
    atencionId = atencion.id;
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
  if (movilFixtureId) await db.query("DELETE FROM public.movil WHERE id = $1", [movilFixtureId]);
  if (baseFixtureId) await db.query("DELETE FROM public.base WHERE id = $1", [baseFixtureId]);
  for (const id of [solicitudRegistradaId, solicitudCamaId, solicitudDespachadaId]) {
    if (id) await db.query("DELETE FROM public.solicitud_traslado WHERE id = $1", [id]);
  }
  for (const id of pacienteIds) {
    if (id) await db.query("DELETE FROM public.paciente WHERE id = $1", [id]);
  }
  await db.end();
});

test("inventario: todas las páginas .astro de src/pages están cubiertas en KIN-032", () => {
  const encontradas = listarPaginasAstro(RAIZ_PAGINAS).map(patronRutaPagina).sort();
  const cubiertas = [...RUTAS_AUDITADAS.map((item) => item.patron), ...RUTAS_REDIRECCION].sort();
  expect(cubiertas).toEqual(encontradas);
});

for (const item of RUTAS_AUDITADAS) {
  test(`accesibilidad WCAG 2.2 AA, targets y teclado en ${item.patron}`, async ({ page }) => {
    if (item.rol) {
      const cuenta = cuentas[item.rol]!;
      await iniciarSesion(page, cuenta.correo, cuenta.clave);
    }
    const ruta = item.ruta();
    const respuesta = await page.goto(ruta);
    expect(respuesta?.status(), `status HTTP de ${ruta}`).toBe(200);
    await expect(page.getByRole("heading", { name: item.encabezado }).first()).toBeVisible();
    await auditarPagina(page, item.patron);
  });
}

test("redirección de /pwa aterriza en página accesible", async ({ page }) => {
  const cuenta = cuentas.tripulacion!;
  await iniciarSesion(page, cuenta.correo, cuenta.clave);
  await page.goto("/pwa");
  await expect(page).toHaveURL(/\/pwa\/atenciones$/);
  await auditarPagina(page, "/pwa -> /pwa/atenciones");
});

test("página 404 personalizada cumple WCAG 2.2 AA, targets y teclado", async ({ page }) => {
  const cuenta = cuentas.operadora!;
  await iniciarSesion(page, cuenta.correo, cuenta.clave);
  const respuesta = await page.goto("/consola/ruta-inexistente-kin032");
  expect(respuesta?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
  await auditarPagina(page, "/404");
});

test("teclado en /login: Tab, toggle de contraseña y alerta de error accesible", async ({ page }) => {
  await page.goto("/login?error=credenciales_invalidas");
  const alerta = page.getByTestId("login-error-alert");
  await expect(alerta).toBeVisible();
  await expect(alerta).toBeFocused();
  await auditarPagina(page, "/login?error=credenciales_invalidas");

  await page.locator("#email").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#password")).toBeFocused();
  await page.keyboard.press("Tab");
  const toggle = page.getByTestId("password-toggle-button");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#password")).toHaveAttribute("type", "text");
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("login-submit-button")).toBeFocused();
});

test("teclado en consola: saltar al contenido, menú móvil en 360 px y validación de alta", async ({
  page,
}, testInfo) => {
  const cuenta = cuentas.operadora!;
  await iniciarSesion(page, cuenta.correo, cuenta.clave);
  await page.goto("/consola/solicitudes/nueva");
  await expect(page.getByRole("heading", { name: "Nueva solicitud de traslado" })).toBeVisible();

  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.keyboard.press("Tab");
  const skipLink = page.locator('a[href="#contenido"]');
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#contenido$/);

  if (testInfo.project.name === "accesibilidad-360") {
    // Hanami reemplazó la navegación hamburguesa en <details data-menu-movil> por la franja
    // superior con desplazamiento horizontal (plan ODD T1, S2-S3). El equivalente de teclado:
    // el enlace activo de la franja es visible y alcanzable a 360 px sin depender del puntero.
    const enlaceActivo = page.locator(
      'header nav[aria-label="Navegación móvil"] a[aria-current="page"]',
    );
    await enlaceActivo.focus();
    await expect(enlaceActivo).toBeVisible();
    await expect(enlaceActivo).toBeFocused();
    await auditarPagina(page, "/consola/solicitudes/nueva (franja de navegación móvil)");
  }

  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByRole("button", { name: "Registrar solicitud" }).click();
  await expect(page.locator("#pacienteCodigo")).toBeFocused();
  await expect(page.locator("#pacienteCodigo")).toHaveAttribute("aria-invalid", "true");
  await auditarPagina(page, "/consola/solicitudes/nueva (errores validación)");

  await page.goto(`/consola/solicitudes/${solicitudRegistradaId}`);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByRole("button", { name: "Guardar evaluación" }).click();
  await expect(page.locator("#accion")).toBeFocused();
  await auditarPagina(page, "/consola/solicitudes/{id} (errores evaluación)");
});

test("teclado en /admin/usuarios: abrir detalle de cuenta mantiene accesibilidad", async ({ page }) => {
  const cuenta = cuentas.admin!;
  await iniciarSesion(page, cuenta.correo, cuenta.clave);
  await page.goto("/admin/usuarios");
  const summary = page.locator("details.detalle-animado > summary").filter({ visible: true }).first();
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(summary.locator("..")).toHaveAttribute("open", "");
  await auditarPagina(page, "/admin/usuarios (detalle abierto)");
});

test("caminos rechazados: avisos por rol ajeno, 404 por UUID inválido y filtros inválidos son accesibles", async ({
  page,
}) => {
  const operadora = cuentas.operadora!;
  await iniciarSesion(page, operadora.correo, operadora.clave);

  for (const ruta of [
    "/consola/cama",
    "/consola/exportacion",
    `/consola/solicitudes/${RUTA_UUID_INVALIDO}`,
    `/consola/historial/${RUTA_UUID_INVALIDO}`,
    "/consola/solicitudes?desde=2026-11-10&hasta=2026-10-01",
  ]) {
    await page.goto(ruta);
    await auditarPagina(page, `rechazo:${ruta}`);
  }

  const jefatura = cuentas.jefatura!;
  await page.context().clearCookies();
  await iniciarSesion(page, jefatura.correo, jefatura.clave);
  await page.goto("/consola/indicadores?desde=2026-11-10&hasta=2026-10-01");
  await auditarPagina(page, "rechazo:/consola/indicadores (rango invertido)");

  const gestor = cuentas.gestor_cama!;
  await page.context().clearCookies();
  await iniciarSesion(page, gestor.correo, gestor.clave);
  for (const ruta of ["/consola/solicitudes/nueva", `/consola/cama/${RUTA_UUID_INVALIDO}`]) {
    await page.goto(ruta);
    await auditarPagina(page, `rechazo:${ruta}`);
  }
  await page.goto(`/consola/cama/${solicitudCamaId}`);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByRole("button", { name: "Registrar intento" }).click();
  await expect(page.locator("#resumenErrores")).toBeVisible();
  await auditarPagina(page, "rechazo:/consola/cama/{id} (errores intento)");

  const admin = cuentas.admin!;
  await page.context().clearCookies();
  await iniciarSesion(page, admin.correo, admin.clave);
  await page.goto("/pwa/atenciones");
  await auditarPagina(page, "rechazo:/pwa/atenciones (admin)");

  const tripulacion = cuentas.tripulacion!;
  await page.context().clearCookies();
  await iniciarSesion(page, tripulacion.correo, tripulacion.clave);
  await page.goto(`/pwa/atenciones/${RUTA_UUID_INVALIDO}`);
  await auditarPagina(page, `rechazo:/pwa/atenciones/${RUTA_UUID_INVALIDO}`);
});
