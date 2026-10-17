import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { crearClienteAdmin } from "../../src/lib/supabase/admin";
import { registrarAcceso } from "../../src/lib/supabase/auditoria";
import {
  LOCAL_API_URL,
  LOCAL_SERVICE_ROLE_KEY,
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

const recurso = "cuenta:kin003-integracion";
let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
  } catch (error) {
    setupError = error;
  }
});

afterEach(async () => {
  await pool.query("DELETE FROM public.auditoria_acceso WHERE recurso = $1", [recurso]);
});

afterAll(async () => {
  try {
    await limpiar();
  } finally {
    await pool.end();
  }
});

function admin() {
  return crearClienteAdmin({ url: LOCAL_API_URL, serviceRoleKey: LOCAL_SERVICE_ROLE_KEY });
}

test("registrarAcceso persists a login row with ip, user agent and the account key", async () => {
  assertSetupReady(setupError);
  await registrarAcceso(admin(), {
    usuarioId: fixtures.users.operadora,
    accion: "login",
    recurso,
    resultado: "exito",
    ip: "127.0.0.1",
    userAgent: "vitest-sintetico",
    ocurridoEn: new Date("2026-01-01T12:00:00.000Z"),
  });

  const rows = await pool.query(
    `SELECT usuario_id, accion, resultado, host(ip) AS ip, user_agent, ocurrido_en
     FROM public.auditoria_acceso WHERE recurso = $1`,
    [recurso],
  );
  expect(rows.rows).toEqual([
    {
      usuario_id: fixtures.users.operadora,
      accion: "login",
      resultado: "exito",
      ip: "127.0.0.1",
      user_agent: "vitest-sintetico",
      ocurrido_en: new Date("2026-01-01T12:00:00.000Z"),
    },
  ]);
});

test("a failed login is stored without usuario_id, as Tabla 62 requires", async () => {
  assertSetupReady(setupError);
  await registrarAcceso(admin(), {
    usuarioId: null,
    accion: "login",
    recurso,
    resultado: "rechazo",
    ip: null,
    userAgent: null,
    ocurridoEn: new Date("2026-01-01T12:00:00.000Z"),
  });

  const rows = await pool.query("SELECT usuario_id FROM public.auditoria_acceso WHERE recurso = $1", [recurso]);
  expect(rows.rows).toEqual([{ usuario_id: null }]);
});

test("authenticated clients still cannot write the audit log directly", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE authenticated");
    let code: string | undefined;
    try {
      await client.query(
        `INSERT INTO public.auditoria_acceso (accion, recurso, resultado, ocurrido_en)
         VALUES ('login', $1, 'exito', now())`,
        [recurso],
      );
    } catch (error) {
      code = (error as { code?: string }).code;
    }
    expect(code).toBe("42501");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
