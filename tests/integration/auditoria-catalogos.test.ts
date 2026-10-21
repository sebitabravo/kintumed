import type { PoolClient } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

// KIN-008 · EC-04 · D-51: todo cambio en un catálogo deja fila en auditoria_acceso («cambios de catálogo», Tabla 62).
const CATALOGOS = [
  "rol",
  "tipo_movil",
  "tipo_hito",
  "clave_traslado",
  "base",
  "recinto",
  "via_ingreso",
  "motivo_suspension",
  "requerimiento",
  "documento_tipo",
  "tipo_incidente",
  "servicio",
  "movil",
  "motivo_rechazo",
] as const;
const ADMIN_ID = "00000000-0000-4000-8000-000000005101";
const OPERADORA_ID = "00000000-0000-4000-8000-000000005102";
const BASE_ID = 9901;
const VIA_ID = 9902;

let setupError: unknown;
let client: PoolClient | undefined;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  assertSetupReady(setupError);
  client = await pool.connect();
  await client.query("BEGIN");
  await client.query(
    `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, activo, creado_en) VALUES
       ($1, (SELECT id FROM public.rol WHERE codigo = 'admin'), 'Admin sintético EC-04', 'Administración', TRUE, now()),
       ($2, (SELECT id FROM public.rol WHERE codigo = 'operadora'), 'Operadora sintética EC-04', 'Personal de prueba', TRUE, now())`,
    [ADMIN_ID, OPERADORA_ID],
  );
  await client.query("INSERT INTO public.base (id, codigo, nombre) VALUES ($1, 'AUD', 'Base de auditoría')", [BASE_ID]);
});

afterEach(async () => {
  try {
    await client?.query("ROLLBACK");
  } finally {
    client?.release();
    client = undefined;
  }
});

async function comoUsuario(id: string): Promise<void> {
  await client!.query("SET LOCAL ROLE authenticated");
  await client!.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [id]);
}

async function filasDeCatalogo(recurso: string, accion: string) {
  await client!.query("RESET ROLE");
  const { rows } = await client!.query<{ usuario_id: string | null; accion: string; resultado: string }>(
    `SELECT usuario_id, accion, resultado FROM public.auditoria_acceso
     WHERE recurso = $1 AND accion = $2 ORDER BY id`,
    [recurso, accion],
  );
  return rows;
}

test("cada catálogo, incluido motivo_rechazo (D-55), tiene un trigger de auditoría de cambios (EC-04)", async () => {
  const { rows } = await client!.query<{ tabla: string }>(
    `SELECT c.relname AS tabla FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
     WHERE t.tgname = c.relname || '_auditar_catalogo' AND NOT t.tgisinternal`,
  );
  expect(rows.map((row) => row.tabla).sort()).toEqual([...CATALOGOS].sort());
});

test("un UPDATE de admin sobre un catálogo deja la fila de auditoría con usuario, acción y recurso", async () => {
  await comoUsuario(ADMIN_ID);
  const updated = await client!.query("UPDATE public.base SET nombre = 'Base auditada' WHERE id = $1", [BASE_ID]);
  expect(updated.rowCount).toBe(1);

  expect(await filasDeCatalogo(`base:${BASE_ID}`, "catalogo_update")).toEqual([
    { usuario_id: ADMIN_ID, accion: "catalogo_update", resultado: "exito" },
  ]);
});

test("INSERT de admin queda auditado y DELETE queda denegado (CU-14: solo desactivar)", async () => {
  await comoUsuario(ADMIN_ID);
  await client!.query("INSERT INTO public.via_ingreso (id, nombre) VALUES ($1, 'Vía de auditoría')", [VIA_ID]);

  expect(await filasDeCatalogo(`via_ingreso:${VIA_ID}`, "catalogo_insert")).toEqual([
    { usuario_id: ADMIN_ID, accion: "catalogo_insert", resultado: "exito" },
  ]);

  // `filasDeCatalogo` vuelve a postgres con RESET ROLE: el DELETE debe ir como authenticated.
  await comoUsuario(ADMIN_ID);
  await client!.query("SAVEPOINT sin_borrado");
  await expect(client!.query("DELETE FROM public.via_ingreso WHERE id = $1", [VIA_ID])).rejects.toMatchObject({
    code: "42501",
  });
  await client!.query("ROLLBACK TO SAVEPOINT sin_borrado");
  expect(await filasDeCatalogo(`via_ingreso:${VIA_ID}`, "catalogo_delete")).toEqual([]);
});

test("un intento de operadora sobre un catálogo no cambia la fila y no deja auditoría de cambio", async () => {
  await comoUsuario(OPERADORA_ID);
  const intento = await client!.query("UPDATE public.base SET nombre = 'Intento no autorizado' WHERE id = $1", [BASE_ID]);
  expect(intento.rowCount).toBe(0);

  expect(await filasDeCatalogo(`base:${BASE_ID}`, "catalogo_update")).toEqual([]);
});
