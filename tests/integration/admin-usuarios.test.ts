import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { cambiarCuenta, crearCuenta, listarCuentas, revocarSesionesCuenta } from "@/lib/admin/servicio-usuarios";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoAdminUsuarios } from "@/lib/supabase/admin-usuarios";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  LOCAL_API_URL,
  LOCAL_SERVICE_ROLE_KEY,
  limpiar,
  pool,
} from "./_bootstrap";

const admin = crearClienteAdmin({ url: LOCAL_API_URL, serviceRoleKey: LOCAL_SERVICE_ROLE_KEY });
const puerto = crearPuertoAdminUsuarios(admin);
const creadas: string[] = [];

let setupError: unknown;
let client: PoolClient | undefined;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
  } catch (error) {
    setupError = error;
  }
});

beforeEach(async () => {
  assertSetupReady(setupError);
  client = await pool.connect();
  await client.query("BEGIN");
});

afterEach(async () => {
  if (!client) return;
  try {
    await client.query("ROLLBACK");
  } finally {
    client.release();
    client = undefined;
  }
});

afterAll(async () => {
  try {
    for (const id of creadas) {
      await pool.query("DELETE FROM public.usuario WHERE id = $1", [id]);
      await admin.auth.admin.deleteUser(id);
    }
    await limpiar();
  } finally {
    await pool.end();
  }
});

const adminsActivosExcepto = async (excluidos: string[]): Promise<string[]> => {
  const { rows } = await pool.query<{ id: string }>(
    "SELECT u.id FROM public.usuario u JOIN public.rol r ON r.id = u.rol_id WHERE r.codigo = 'admin' AND u.activo AND NOT (u.id = ANY($1::uuid[]))",
    [excluidos],
  );
  return rows.map((fila) => fila.id);
};

const crearTemporal = async (correo: string, rol: "admin" | "operadora") => {
  const res = await crearCuenta(puerto, fixtures.users.admin, {
    correo,
    contrasenaInicial: "clave-inicial-kin028",
    rol,
    nombreVisible: "Cuenta temporal sintética",
  });
  if (!res.ok) throw new Error(`crear cuenta temporal: ${res.codigo}`);
  creadas.push(res.valor.id);
  return res.valor.id;
};

it("solo service_role puede ejecutar admin_revocar_sesiones", async () => {
  await client!.query("SET LOCAL ROLE authenticated");

  await expect(
    client!.query("SELECT public.admin_revocar_sesiones($1, $2)", [fixtures.users.admin, fixtures.users.operadora]),
  ).rejects.toMatchObject({ code: "42501" });
});

it("admin_revocar_sesiones borra las sesiones de la cuenta y audita la revocación", async () => {
  await client!.query("INSERT INTO auth.sessions (id, user_id) VALUES (gen_random_uuid(), $1)", [fixtures.users.operadora]);
  await client!.query("SET LOCAL ROLE service_role");

  const res = await client!.query("SELECT public.admin_revocar_sesiones($1, $2) AS eliminadas", [
    fixtures.users.admin,
    fixtures.users.operadora,
  ]);

  expect(res.rows[0].eliminadas).toBe(1);
  const auditoria = await client!.query(
    "SELECT resultado FROM public.auditoria_acceso WHERE accion = 'sesiones_revocar' AND recurso = $1",
    [`usuario:${fixtures.users.operadora}`],
  );
  expect(auditoria.rows).toEqual([{ resultado: "ok" }]);
});

it("un actor sin rol admin no puede aplicar cambios por la función SQL, aunque salte el servicio", async () => {
  const { error } = await admin.rpc("admin_aplicar_cambio_usuario", {
    p_actor: fixtures.users.operadora,
    p_objetivo: fixtures.users.admin,
    p_rol_codigo: null,
    p_activo: false,
  });

  expect(error?.message).toBe("rol_no_autorizado");
});

it("cambiar el rol sincroniza app_metadata.role y audita el cambio", async () => {
  try {
    const res = await cambiarCuenta(puerto, fixtures.users.admin, fixtures.users.operadora, { rol: "jefatura" });
    expect(res).toEqual({ ok: true, valor: undefined });

    const meta = await pool.query("SELECT raw_app_meta_data->>'role' AS rol FROM auth.users WHERE id = $1", [
      fixtures.users.operadora,
    ]);
    expect(meta.rows[0].rol).toBe("jefatura");

    const auditoria = await pool.query(
      "SELECT resultado FROM public.auditoria_acceso WHERE accion = 'usuario_rol' AND recurso = $1",
      [`usuario:${fixtures.users.operadora}`],
    );
    expect(auditoria.rows.map((fila) => fila.resultado)).toContain("ok");
  } finally {
    await cambiarCuenta(puerto, fixtures.users.admin, fixtures.users.operadora, { rol: "operadora" });
  }
});

it("rechaza con correo_duplicado una segunda cuenta con el mismo correo", async () => {
  const correo = "duplicado-kin028@kintumed.test";
  await crearTemporal(correo, "operadora");

  const segunda = await crearCuenta(puerto, fixtures.users.admin, {
    correo,
    contrasenaInicial: "clave-inicial-kin028",
    rol: "operadora",
    nombreVisible: "Duplicada",
  });

  expect(segunda).toEqual({ ok: false, estado: 409, codigo: "correo_duplicado" });
});

it("borra la cuenta Auth si el registro en usuario falla (compensación real)", async () => {
  const correo = "compensacion-kin028@kintumed.test";
  const puertoFallido = {
    ...puerto,
    registrarUsuario: async () => ({ ok: false as const, codigo: "error_interno" }),
  };

  const res = await crearCuenta(puertoFallido, fixtures.users.admin, {
    correo,
    contrasenaInicial: "clave-inicial-kin028",
    rol: "operadora",
    nombreVisible: "Compensación",
  });

  expect(res).toEqual({ ok: false, estado: 500, codigo: "error_interno" });
  const restante = await pool.query("SELECT id FROM auth.users WHERE email = $1", [correo]);
  expect(restante.rowCount).toBe(0);
});

it("impide dejar el sistema sin admin activo, con el bloqueo dentro de la transacción", async () => {
  const temporal = await crearTemporal("admin-ultimo-kin028@kintumed.test", "admin");
  await cambiarCuenta(puerto, fixtures.users.admin, temporal, { activo: false });

  // La semilla puede dejar otros admins activos: se apagan solo durante esta prueba y se restauran al final.
  const otros = await adminsActivosExcepto([fixtures.users.admin, temporal]);
  await pool.query("UPDATE public.usuario SET activo = FALSE WHERE id = ANY($1::uuid[])", [otros]);
  try {
    const degradarse = await cambiarCuenta(puerto, fixtures.users.admin, fixtures.users.admin, { rol: "operadora" });

    expect(degradarse).toEqual({ ok: false, estado: 409, codigo: "ultimo_admin_activo" });
  } finally {
    await pool.query("UPDATE public.usuario SET activo = TRUE WHERE id = ANY($1::uuid[])", [otros]);
    await pool.query(
      "UPDATE public.usuario SET rol_id = (SELECT id FROM public.rol WHERE codigo = 'admin'), activo = TRUE WHERE id = $1",
      [fixtures.users.admin],
    );
  }
});

it("revoca sesiones de una cuenta existente y devuelve ok", async () => {
  const res = await revocarSesionesCuenta(puerto, fixtures.users.admin, fixtures.users.operadora);

  expect(res).toEqual({ ok: true, valor: undefined });
});

it("lista las cuentas con su rol y estado, paginadas", async () => {
  // Determinista aunque la base acumule cuentas (E2E): se recorren las páginas hasta hallar la cuenta del fixture.
  let encontrada: { rol?: string; activo?: boolean } | undefined;
  let tamanoPagina = 0;
  for (let pagina = 1; pagina <= 100 && !encontrada; pagina += 1) {
    const res = await listarCuentas(puerto, fixtures.users.admin, pagina);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    tamanoPagina = res.valor.tamanoPagina;
    encontrada = res.valor.filas.find((cuenta) => cuenta.id === fixtures.users.operadora);
    if (res.valor.filas.length < tamanoPagina) break;
  }
  expect(encontrada).toMatchObject({ rol: "operadora", activo: true });
  expect(tamanoPagina).toBe(50);
});
