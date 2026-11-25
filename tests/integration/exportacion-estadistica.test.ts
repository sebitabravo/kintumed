import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

type DbError = { code?: string; message?: string };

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
    await limpiar();
  } finally {
    await pool.end();
  }
});

async function comoRol(
  client: PoolClient,
  sesion: { usuarioId: string } | { servicio: true },
  sql: string,
  values: unknown[] = [],
): Promise<{ rows: Record<string, unknown>[]; error?: DbError }> {
  await client.query("SAVEPOINT exportacion");
  try {
    if ("servicio" in sesion) {
      await client.query("SET LOCAL ROLE service_role");
    } else {
      await client.query("SET LOCAL ROLE authenticated");
      await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [sesion.usuarioId]);
    }
    const resultado = await client.query(sql, values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT exportacion");
    return { rows: resultado.rows };
  } catch (caught) {
    await client.query("ROLLBACK TO SAVEPOINT exportacion");
    await client.query("RELEASE SAVEPOINT exportacion");
    return { rows: [], error: caught as DbError };
  }
}

describe("exportacion_estadistica (KIN-027)", () => {
  it("retira a las sesiones autenticadas el permiso de registrar metadatos", async () => {
    assertSetupReady(setupError);
    const { rows } = await pool.query<{ permitido: boolean }>(`
      SELECT has_function_privilege(
        'authenticated', 'public.registrar_exportacion_estadistica(date,date,text,integer,text)', 'execute'
      ) AS permitido
    `);
    expect(rows[0]?.permitido).toBe(false);
  });

  it("solo el servidor registra exportaciones de jefatura activa y conserva actor y hash", async () => {
    assertSetupReady(setupError);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const registrar = `
        SELECT public.registrar_exportacion_estadistica(
          $1::uuid, '2026-11-01'::date, '2026-11-30'::date, 'csv', 2, $2::text
        ) AS id
      `;
      const hash = "a".repeat(64);
      const operadora = await comoRol(client, { servicio: true }, registrar, [fixtures.users.operadora, hash]);
      expect(operadora.error?.message).toContain("rol_no_autorizado");

      const permiso = await client.query<{ permitido: boolean }>(`
        SELECT has_function_privilege('authenticated',
          'public.registrar_exportacion_estadistica(uuid,date,date,text,integer,text)', 'execute') AS permitido
      `);
      expect(permiso.rows[0]?.permitido).toBe(false);

      const jefatura = await comoRol(client, { servicio: true }, registrar, [fixtures.users.jefatura, hash]);
      expect(jefatura.error).toBeUndefined();
      const id = jefatura.rows[0]?.id;
      expect(id).toBeTruthy();

      const hashInvalido = await comoRol(client, { servicio: true }, registrar, [fixtures.users.jefatura, "aaaa"]);
      expect(hashInvalido.error?.message).toContain("datos_invalidos");

      const update = await comoRol(
        client,
        { usuarioId: fixtures.users.jefatura },
        "UPDATE public.exportacion_estadistica SET filas = 99 WHERE id = $1",
        [id],
      );
      expect(update.rows).toHaveLength(0);

      const lectura = await comoRol(
        client,
        { usuarioId: fixtures.users.auditor },
        "SELECT filas, generado_por, hash_sha256 FROM public.exportacion_estadistica WHERE id = $1",
        [id],
      );
      expect(lectura.rows[0]).toEqual({ filas: 2, generado_por: fixtures.users.jefatura, hash_sha256: hash });

      await client.query("UPDATE public.usuario SET activo = false WHERE id = $1", [fixtures.users.jefatura]);
      const inactivo = await comoRol(client, { servicio: true }, registrar, [fixtures.users.jefatura, hash]);
      expect(inactivo.error?.message).toContain("rol_no_autorizado");
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
