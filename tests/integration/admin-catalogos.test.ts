import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoAdminCatalogos } from "@/lib/supabase/admin-catalogos";
import { agregarElementoCatalogo, cambiarVigenciaElemento } from "@/lib/admin/servicio-catalogos";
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
const puerto = crearPuertoAdminCatalogos(admin);
const sufijo = Date.now().toString(36);
const elementosCreados: { tabla: string; id: number }[] = [];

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
    for (const { tabla, id } of elementosCreados) {
      await pool.query(`DELETE FROM public.${tabla} WHERE id = $1`, [id]);
    }
    await limpiar();
  } finally {
    await pool.end();
  }
});

let secuencia = 0;
const agregarRequerimiento = async (): Promise<number> => {
  secuencia += 1;
  const res = await agregarElementoCatalogo(puerto, fixtures.users.admin, "requerimiento", {
    codigo: `R${sufijo.slice(-4)}${secuencia}`.toUpperCase(),
    nombre: `Requerimiento ${sufijo}-${secuencia}`,
    categoria: "prueba",
  });
  if (!res.ok) throw new Error(`agregar requerimiento: ${res.codigo}`);
  elementosCreados.push({ tabla: "requerimiento", id: res.valor.id });
  return res.valor.id;
};

it("agregar un elemento lo deja vigente y auditado con el actor que lo cargó", async () => {
  const id = await agregarRequerimiento();

  const fila = await pool.query("SELECT vigente FROM public.requerimiento WHERE id = $1", [id]);
  expect(fila.rows[0].vigente).toBe(true);

  const auditoria = await pool.query(
    "SELECT usuario_id FROM public.auditoria_acceso WHERE accion = 'catalogo_insert' AND recurso = $1",
    [`requerimiento:${id}`],
  );
  expect(auditoria.rows[0].usuario_id).toBe(fixtures.users.admin);
});

it("desactivar conserva la fila y audita el cambio de situación", async () => {
  const id = await agregarRequerimiento();

  const res = await cambiarVigenciaElemento(puerto, fixtures.users.admin, "requerimiento", id, false);

  expect(res).toEqual({ ok: true, valor: undefined });
  const fila = await pool.query("SELECT vigente FROM public.requerimiento WHERE id = $1", [id]);
  expect(fila.rows[0].vigente).toBe(false);
  const auditoria = await pool.query(
    "SELECT accion FROM public.auditoria_acceso WHERE accion = 'catalogo_update' AND recurso = $1",
    [`requerimiento:${id}`],
  );
  expect(auditoria.rowCount).toBeGreaterThan(0);
});

it("un requerimiento desactivado no entra en solicitudes nuevas, en ningún camino de escritura", async () => {
  const id = await agregarRequerimiento();
  await cambiarVigenciaElemento(puerto, fixtures.users.admin, "requerimiento", id, false);

  const insercion = await pool
    .query("INSERT INTO public.solicitud_requerimiento (solicitud_id, requerimiento_id) VALUES ($1, $2)", [
      fixtures.requestIds[0],
      id,
    ])
    .then(
      () => null,
      (error: { code?: string; message: string }) => error,
    );

  expect(insercion?.message).toContain("catalogo_inactivo");
});

it("un actor sin rol admin no puede cambiar la situación de un elemento", async () => {
  const id = await agregarRequerimiento();

  const res = await cambiarVigenciaElemento(puerto, fixtures.users.operadora, "requerimiento", id, false);

  expect(res).toEqual({ ok: false, estado: 403, codigo: "rol_no_autorizado" });
});

it("agregar una clave con un número que la unidad ya usa devuelve elemento_duplicado", async () => {
  const res = await agregarElementoCatalogo(puerto, fixtures.users.admin, "clave_traslado", {
    id: "4",
    descripcion: "Duplicada de prueba",
    tipo: "destino",
    requiere_cama: "true",
  });

  expect(res).toEqual({ ok: false, estado: 409, codigo: "elemento_duplicado" });
});

it("cambiar la situación de un elemento inexistente devuelve elemento_no_encontrado", async () => {
  const disponible = await pool.query<{ id: number }>(
    `SELECT n::int AS id FROM generate_series(32000, 32767) n
     WHERE NOT EXISTS (SELECT 1 FROM public.base WHERE id = n) ORDER BY n DESC LIMIT 1`,
  );
  expect(disponible.rows).toHaveLength(1);
  const res = await cambiarVigenciaElemento(puerto, fixtures.users.admin, "base", disponible.rows[0].id, false);

  expect(res).toEqual({ ok: false, estado: 404, codigo: "elemento_no_encontrado" });
});

it("no asigna un móvil a una base inactiva (D-31: las bases sin confirmar no se usan)", async () => {
  const res = await agregarElementoCatalogo(puerto, fixtures.users.admin, "movil", {
    numero: `M${sufijo.slice(-6)}`.toUpperCase(),
    tipo_movil_id: "9001",
    base_id: "9001",
    estado: "disponible",
  });

  expect(res).toEqual({ ok: false, estado: 422, codigo: "referencia_invalida" });
});

// P2.1 (revisión Codex): dos altas concurrentes del mismo catálogo leían el mismo max(id). La segunda debe esperar
// el COMMIT de la primera por un lock de catálogo y recibir el id siguiente, sin error de clave primaria.
const esperarLockDeCatalogo = async (observador: PoolClient, pid: number): Promise<boolean> => {
  for (let intento = 0; intento < 40; intento += 1) {
    const { rowCount } = await observador.query(
      "SELECT 1 FROM pg_locks WHERE pid = $1 AND locktype = 'advisory' AND NOT granted",
      [pid],
    );
    if (rowCount !== 0) return true;
    await new Promise((resolver) => setTimeout(resolver, 50));
  }
  return false;
};

it("dos altas concurrentes del mismo catálogo reciben ids consecutivos sin chocar", async () => {
  const primera = await pool.connect();
  const segunda = await pool.connect();
  let pendiente: Promise<{ rows: { id: number }[] }> | undefined;
  try {
    const crearDatos = (indice: number) => ({
      codigo: `C${sufijo.slice(-4)}${indice}`.toUpperCase(),
      nombre: `Concurrente ${sufijo}-${indice}`,
      categoria: "prueba",
    });
    const llamada = `SELECT public.admin_agregar_elemento_catalogo($1, 'requerimiento', $2::jsonb) AS id`;

    await primera.query("BEGIN");
    const idPrimera = Number((await primera.query(llamada, [fixtures.users.admin, crearDatos(1)])).rows[0].id);
    elementosCreados.push({ tabla: "requerimiento", id: idPrimera });

    const { rows: pidRows } = await segunda.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    pendiente = segunda.query(llamada, [fixtures.users.admin, crearDatos(2)]) as Promise<{ rows: { id: number }[] }>;
    const bloqueada = await esperarLockDeCatalogo(primera, pidRows[0]!.pid);
    expect(bloqueada, "la segunda alta debe esperar el lock de catálogo").toBe(true);

    await primera.query("COMMIT");
    const idSegunda = Number((await pendiente).rows[0]!.id);
    elementosCreados.push({ tabla: "requerimiento", id: idSegunda });
    expect(idSegunda).toBe(idPrimera + 1);
  } finally {
    await primera.query("ROLLBACK").catch(() => undefined);
    // Si una aserción falló antes del COMMIT, la segunda alta puede haber quedado confirmada: se registra para borrarla.
    const resultado = pendiente ? await pendiente.catch(() => undefined) : undefined;
    if (resultado) elementosCreados.push({ tabla: "requerimiento", id: Number(resultado.rows[0]!.id) });
    primera.release();
    segunda.release();
  }
});
