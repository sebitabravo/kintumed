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
  await db.query("DELETE FROM public.auditoria_acceso WHERE usuario_id = $1", [usuarioId]);
  await db.end();
});

test("CP-16: tripulación que visita /admin vuelve a /pwa y queda registrada en auditoría", async ({ page }) => {
  await iniciarSesion(page, correoEfectivo, clave);

  await page.goto("/admin");

  await expect(page).toHaveURL(/\/pwa$/);
  const { rows } = await db.query<{ accion: string; recurso: string; resultado: string }>(
    `SELECT accion, recurso, resultado FROM public.auditoria_acceso
     WHERE usuario_id = $1 AND accion = 'acceso_denegado'`,
    [usuarioId],
  );
  expect(rows).toEqual([{ accion: "acceso_denegado", recurso: "/admin", resultado: "rechazo" }]);
});
