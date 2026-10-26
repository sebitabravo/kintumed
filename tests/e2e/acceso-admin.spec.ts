import pg from "pg";
import { expect, test } from "@playwright/test";
import { asegurarUsuarioSintetico, iniciarSesion } from "./_sesion";

// CP-16 (E2E): la tripulación que visita /admin vuelve a su vista y la denegación queda en auditoria_acceso.
// Datos sintéticos: la cuenta de tripulación es de prueba.
const CORREO_TRIPULACION = "tripulacion-admin.e2e@kintumed.local";

let db: pg.Client;
let usuarioId = "";
let clave = "";
let correoEfectivo = CORREO_TRIPULACION;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const tripulacion = await asegurarUsuarioSintetico(db, {
    correo: CORREO_TRIPULACION,
    rol: "tripulacion",
    nombre: "Tripulación sintética E2E",
    cargo: "Tripulación de prueba",
  });
  usuarioId = tripulacion.id;
  clave = tripulacion.clave;
  correoEfectivo = tripulacion.correo;
});

test.afterAll(async () => {
  await db.end();
});

test("CP-16: deniega /admin a tripulación y conserva su auditoría", async ({ page }) => {
  await iniciarSesion(page, correoEfectivo, clave);

  const contarDenegaciones = async (): Promise<number> => {
    const { rows } = await db.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM public.auditoria_acceso
       WHERE usuario_id = $1 AND accion = 'acceso_denegado' AND recurso = '/admin'`,
      [usuarioId],
    );
    return rows[0].total;
  };
  const antes = await contarDenegaciones();
  await page.goto("/admin");

  await expect(page).toHaveURL(/\/pwa\/atenciones$/);
  expect(await contarDenegaciones()).toBe(antes + 1);
  const { rows } = await db.query<{ accion: string; recurso: string; resultado: string }>(
    `SELECT accion, recurso, resultado FROM public.auditoria_acceso
     WHERE usuario_id = $1 AND accion = 'acceso_denegado' AND recurso = '/admin'
     ORDER BY ocurrido_en DESC, id DESC LIMIT 1`,
    [usuarioId],
  );
  expect(rows[0]).toEqual({ accion: "acceso_denegado", recurso: "/admin", resultado: "rechazo" });
});
