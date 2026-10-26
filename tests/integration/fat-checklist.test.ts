import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { UserRole } from "../../src/db/enums";
import { aplicarMigraciones, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

type DbError = { code: string; message: string };
const checklists = [
  {
    type: "documento",
    insert: `INSERT INTO public.documento_atencion (atencion_id, documento_tipo_id)
      VALUES ($1, $2) RETURNING *`,
    remove: `DELETE FROM public.documento_atencion
      WHERE atencion_id = $1 AND documento_tipo_id = $2 RETURNING *`,
  },
  {
    type: "preparacion",
    insert: `INSERT INTO public.preparacion_atencion (atencion_id, preparacion_tipo_id)
      VALUES ($1, $2) RETURNING *`,
    remove: `DELETE FROM public.preparacion_atencion
      WHERE atencion_id = $1 AND preparacion_tipo_id = $2 RETURNING *`,
  },
] as const;

beforeAll(async () => { await aplicarMigraciones(); await crearUsuariosSinteticos(); });
afterAll(async () => { try { await limpiar(); } finally { await pool.end(); } });

async function transaction(action: (client: PoolClient) => Promise<void>): Promise<void> {
  const client = await pool.connect();
  try { await client.query("BEGIN"); await action(client); }
  finally { await client.query("ROLLBACK"); client.release(); }
}

async function asUser(client: PoolClient, input: { role?: UserRole; sql: string; values: unknown[] }) {
  await client.query("SAVEPOINT checklist_actor");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [
      fixtures.users[input.role ?? "tripulacion"],
    ]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("SELECT set_config('request.jwt.claim.sub', '', true)");
    await client.query("RELEASE SAVEPOINT checklist_actor");
    return { rows: result.rows, count: result.rowCount, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT checklist_actor");
    await client.query("RELEASE SAVEPOINT checklist_actor");
    return { rows: [], count: null, error: error as DbError };
  }
}

async function events(client: PoolClient) {
  return (await client.query(
    `SELECT tipo, datos, actor_id, origen FROM public.evento
     WHERE agregado = 'atencion' AND agregado_id = $1 AND tipo LIKE 'checklist_%' ORDER BY tipo`,
    [fixtures.attentionIds[0]],
  )).rows;
}

for (const checklist of checklists) {
  test(`assigned crew marks and unmarks ${checklist.type} with server audit events`, () =>
    transaction(async (client) => {
    const values = [fixtures.attentionIds[0], 1];
    const marked = await asUser(client, { sql: checklist.insert, values });
    expect(marked.error).toBeUndefined();
    expect(marked.count).toBe(1);
    expect(await events(client)).toEqual([{
      tipo: "checklist_marcado", datos: { tipo: checklist.type, item_id: 1 },
      actor_id: fixtures.users.tripulacion, origen: "pwa",
    }]);
    const unmarked = await asUser(client, { sql: checklist.remove, values });
    expect(unmarked.error).toBeUndefined();
    expect(unmarked.count).toBe(1);
    expect(await events(client)).toEqual([
      { tipo: "checklist_desmarcado", datos: { tipo: checklist.type, item_id: 1 },
        actor_id: fixtures.users.tripulacion, origen: "pwa" },
      { tipo: "checklist_marcado", datos: { tipo: checklist.type, item_id: 1 },
        actor_id: fixtures.users.tripulacion, origen: "pwa" },
    ]);
  }));

  test(`repeated ${checklist.type} marking returns checklist_sin_cambio without another event`, () =>
    transaction(async (client) => {
      const input = { sql: checklist.insert, values: [fixtures.attentionIds[0], 1] };
      expect((await asUser(client, input)).error).toBeUndefined();
      const before = await events(client);
      const repeated = await asUser(client, input);
      expect(repeated.error).toMatchObject({ code: "P0001", message: "checklist_sin_cambio" });
      expect(await events(client)).toEqual(before);
    }));

  test(`removing an absent ${checklist.type} returns zero rows and no event`, () => transaction(async (client) => {
    const before = await events(client);
    const result = await asUser(client, { sql: checklist.remove, values: [fixtures.attentionIds[0], 1] });
    expect(result.error).toBeUndefined();
    expect(result.count).toBe(0);
    expect(await events(client)).toEqual(before);
  }));

  for (const operation of ["insert", "remove"] as const) {
    test(`closed attention rejects ${operation} of ${checklist.type} without an event`, () =>
      transaction(async (client) => {
        const values = [fixtures.attentionIds[0], 1];
        if (operation === "remove") await client.query(checklist.insert, values);
        await client.query(
          "UPDATE public.atencion_traslado SET estado = 'cerrada' WHERE id = $1", [fixtures.attentionIds[0]],
        );
        const before = await events(client);
        const result = await asUser(client, { sql: checklist[operation], values });
        expect(result.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
        expect(await events(client)).toEqual(before);
      }));
  }

  for (const [role, attentionIndex] of [["tripulacion", 1], ["operadora", 0]] as const) {
    test(`${role} cannot mark unauthorized ${checklist.type} (${attentionIndex})`, () => transaction(async (client) => {
      const before = await events(client);
      const result = await asUser(client, {
        role, sql: checklist.insert, values: [fixtures.attentionIds[attentionIndex], 1],
      });
      expect(result.error).toMatchObject({ code: "42501" });
      expect(await events(client)).toEqual(before);
    }));

    test(`${role} cannot remove unauthorized ${checklist.type} (${attentionIndex})`, () =>
    transaction(async (client) => {
      const values = [fixtures.attentionIds[attentionIndex], 1];
      await client.query(checklist.insert, values);
      const before = await events(client);
      const result = await asUser(client, { role, sql: checklist.remove, values });
      expect(result.error).toBeUndefined();
      expect(result.count).toBe(0);
      expect(await events(client)).toEqual(before);
    }));
  }

  test(`D-87 privileged ${checklist.type} loads bypass validation and audit generation`, () =>
    transaction(async (client) => {
      const values = [fixtures.attentionIds[0], 1];
      await client.query(
        "UPDATE public.atencion_traslado SET estado = 'cerrada' WHERE id = $1", [fixtures.attentionIds[0]],
      );
      expect((await client.query(checklist.insert, values)).rowCount).toBe(1);
      expect((await client.query(checklist.remove, values)).rowCount).toBe(1);
      expect(await events(client)).toEqual([]);
    }));
}

test("inactive preparation items are rejected without an audit event", () => transaction(async (client) => {
  await client.query("UPDATE public.preparacion_tipo SET vigente = false WHERE id = 1");
  const result = await asUser(client, {
    sql: checklists[1].insert, values: [fixtures.attentionIds[0], 1],
  });
  expect(result.error).toMatchObject({ code: "P0001", message: "item_no_vigente" });
  expect(await events(client)).toEqual([]);
}));

test("the checklist trigger function is security definer with pinned search_path and no exposed execution", () =>
  transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT p.prosecdef, p.proconfig,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
        has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute
       FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'registrar_checklist_evento'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ prosecdef: true, authenticated_execute: false, anon_execute: false });
    expect(rows[0].proconfig).toContain('search_path=""');
  }));
