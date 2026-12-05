import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearCuenta, restablecerClaveCuenta } from "@/lib/admin/servicio-usuarios";
import { cambiarClavePropia } from "@/lib/clave/servicio-cambio";
import { claveCuenta, MAX_INTENTOS_FALLIDOS } from "@/lib/login";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoAdminUsuarios } from "@/lib/supabase/admin-usuarios";
import { crearPuertoCambioClave } from "@/lib/supabase/cambio-clave";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  LOCAL_ANON_KEY,
  LOCAL_API_URL,
  LOCAL_SERVICE_ROLE_KEY,
  limpiar,
  pool,
} from "./_bootstrap";

// Restablecimiento y cambio de clave contra Auth y Postgres reales. Las cuentas se crean por el servicio y se
// borran al final. No hay transacción por prueba: GoTrue escribe por su propia conexión y no vería un BEGIN ajeno.
const admin = crearClienteAdmin({ url: LOCAL_API_URL, serviceRoleKey: LOCAL_SERVICE_ROLE_KEY });
const puerto = crearPuertoAdminUsuarios(admin);
const creadas: string[] = [];
const CLAVE_TEMPORAL = "Clave-Temporal-Kin048";
const CLAVE_PROPIA = "Clave-Propia-Kin048-2026";

let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    for (const id of creadas) {
      await pool.query("DELETE FROM auth.sessions WHERE user_id = $1", [id]);
      // La auditoría del restablecimiento referencia a la cuenta: sin borrarla, la FK impide quitar el usuario.
      await pool.query("DELETE FROM public.auditoria_acceso WHERE usuario_id = $1", [id]);
      await pool.query("DELETE FROM public.usuario WHERE id = $1", [id]);
      await admin.auth.admin.deleteUser(id);
    }
    await limpiar();
  } finally {
    await pool.end();
  }
});

const crearCuentaSintetica = async (correo: string): Promise<string> => {
  const res = await crearCuenta(puerto, fixtures.users.admin, { correo, rol: "operadora", nombreVisible: "Cuenta clave" });
  if (!res.ok) throw new Error(`crear cuenta: ${res.codigo}`);
  creadas.push(res.valor.id);
  return res.valor.id;
};

const metaDe = async (id: string) => {
  const { rows } = await pool.query<{ rol: string | null; marca: string | null }>(
    "SELECT raw_app_meta_data->>'role' AS rol, raw_app_meta_data->>'debe_cambiar_clave' AS marca FROM auth.users WHERE id = $1",
    [id],
  );
  return rows[0];
};

it("el alta deja la cuenta con la marca de cambio y conserva el rol en app_metadata", async () => {
  assertSetupReady(setupError);
  const id = await crearCuentaSintetica("alta-clave-kin048@kintumed.test");

  expect(await metaDe(id)).toEqual({ rol: "operadora", marca: "true" });
});

it("restablecer fija la clave, revoca sesiones, mantiene el rol y audita, en la base real", async () => {
  assertSetupReady(setupError);
  const id = await crearCuentaSintetica("restablecer-clave-kin048@kintumed.test");
  await pool.query("INSERT INTO auth.sessions (id, user_id) VALUES (gen_random_uuid(), $1), (gen_random_uuid(), $1)", [id]);

  const res = await restablecerClaveCuenta(puerto, fixtures.users.admin, id, () => CLAVE_TEMPORAL);

  expect(res).toEqual({ ok: true, valor: { claveTemporal: CLAVE_TEMPORAL } });
  expect(await metaDe(id)).toEqual({ rol: "operadora", marca: "true" });
  const sesiones = await pool.query("SELECT count(*)::int AS total FROM auth.sessions WHERE user_id = $1", [id]);
  expect(sesiones.rows[0].total).toBe(0);
  const auditoria = await pool.query<{ resultado: string; usuario_id: string }>(
    "SELECT resultado, usuario_id FROM public.auditoria_acceso WHERE accion = 'usuario_clave_restablecida' AND recurso = $1",
    [`usuario:${id}`],
  );
  expect(auditoria.rows).toEqual([{ resultado: "exito", usuario_id: fixtures.users.admin }]);
});

it("la clave temporal sirve para ingresar: Auth la acepta con el correo de la cuenta", async () => {
  assertSetupReady(setupError);
  const correo = "ingreso-clave-kin048@kintumed.test";
  const id = await crearCuentaSintetica(correo);
  await restablecerClaveCuenta(puerto, fixtures.users.admin, id, () => CLAVE_TEMPORAL);

  const cliente = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await cliente.auth.signInWithPassword({ email: correo, password: CLAVE_TEMPORAL });
  await cliente.auth.signOut({ scope: "local" });

  expect(error).toBeNull();
});

it("autorestablecimiento no cambia la clave ni la marca del administrador", async () => {
  assertSetupReady(setupError);

  const res = await restablecerClaveCuenta(puerto, fixtures.users.admin, fixtures.users.admin, () => CLAVE_TEMPORAL);

  expect(res).toEqual({ ok: false, estado: 409, codigo: "autorestablecimiento" });
  expect((await metaDe(fixtures.users.admin))?.marca ?? null).toBeNull();
});

it("el cambio propio limpia la marca, conserva el rol y audita sin escribir la clave", async () => {
  assertSetupReady(setupError);
  const id = await crearCuentaSintetica("cambio-propio-kin048@kintumed.test");
  const puertoCambio = crearPuertoCambioClave(admin);

  expect(await puertoCambio.fijarClavePropia(id, CLAVE_PROPIA)).toEqual({ ok: true });
  await puertoCambio.registrarAuditoria(id, "exito");

  expect(await metaDe(id)).toEqual({ rol: "operadora", marca: "false" });
  const auditoria = await pool.query<{ accion: string; resultado: string }>(
    "SELECT accion, resultado FROM public.auditoria_acceso WHERE usuario_id = $1 AND accion = 'usuario_clave_cambiada'",
    [id],
  );
  expect(auditoria.rows).toEqual([{ accion: "usuario_clave_cambiada", resultado: "exito" }]);
  expect(JSON.stringify(auditoria.rows)).not.toContain(CLAVE_PROPIA);
});

it("agotados los intentos con clave actual incorrecta, el cambio se bloquea aunque la siguiente sea correcta", async () => {
  assertSetupReady(setupError);
  // Clave HMAC sintética de prueba: solo seudonimiza el recurso del contador en la base local.
  vi.stubEnv("AUDIT_HMAC_KEY", "hmac-sintetica-integracion");
  // La verificación de la clave actual usa el cliente anon contra el Auth local.
  vi.stubEnv("PUBLIC_SUPABASE_URL", LOCAL_API_URL);
  vi.stubEnv("PUBLIC_SUPABASE_ANON_KEY", LOCAL_ANON_KEY);
  const correo = "bloqueo-cambio-kin048@kintumed.test";
  const alta = await crearCuenta(
    puerto,
    fixtures.users.admin,
    { correo, rol: "operadora", nombreVisible: "Cuenta bloqueo" },
    () => CLAVE_TEMPORAL,
  );
  if (!alta.ok) throw new Error(`crear cuenta: ${alta.codigo}`);
  creadas.push(alta.valor.id);
  const usuario = { id: alta.valor.id, correo };
  const puertoCambio = crearPuertoCambioClave(admin);

  try {
    for (let intento = 0; intento < MAX_INTENTOS_FALLIDOS; intento += 1) {
      const res = await cambiarClavePropia(puertoCambio, usuario, {
        claveActual: "Clave-Equivocada-Kin048",
        claveNueva: CLAVE_PROPIA,
      });
      expect(res).toMatchObject({ ok: false, codigo: "clave_actual_incorrecta" });
    }
    const bloqueado = await cambiarClavePropia(puertoCambio, usuario, {
      claveActual: CLAVE_TEMPORAL,
      claveNueva: CLAVE_PROPIA,
    });

    expect(bloqueado).toEqual({ ok: false, estado: 429, codigo: "clave_bloqueada" });
    expect((await metaDe(alta.valor.id))?.marca).toBe("true");
  } finally {
    await pool.query("DELETE FROM public.bloqueo_login WHERE recurso = $1", [
      claveCuenta(correo, "hmac-sintetica-integracion"),
    ]);
    vi.unstubAllEnvs();
  }
});
