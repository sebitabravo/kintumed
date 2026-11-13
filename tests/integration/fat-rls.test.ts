import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { USER_ROLES, type UserRole } from "../../src/db/enums";
import {
  aplicarMigraciones, crearUsuariosSinteticos, fixtures, limpiar, pool,
} from "./_bootstrap";

const timestamp = "2026-01-01T12:00:00.000Z";
const eventId = "00000000-0015-4000-8000-000000000001";
const hitoId = "00000000-0015-4000-8000-000000000002";

beforeAll(async () => { await aplicarMigraciones(); await crearUsuariosSinteticos(); });
afterAll(async () => { try { await limpiar(); } finally { await pool.end(); } });

async function transaction(action: (client: PoolClient) => Promise<void>): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO public.evento (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
       VALUES ($1, 'atencion', $2, 'fixture', $3, 'sistema', $4, $4)`,
      [eventId, fixtures.attentionIds[0], fixtures.users.tripulacion, timestamp],
    );
    await client.query(
      `INSERT INTO public.hito_atencion (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
       VALUES ($1, $2, 30001, $3, $4, $5)`,
      [hitoId, fixtures.attentionIds[0], timestamp, fixtures.users.tripulacion, eventId],
    );
    await client.query(
      `INSERT INTO public.preparacion_tipo (id, codigo, nombre)
       VALUES (30015, 'K15PREP', 'Preparación sintética KIN-015')`,
    );
    await action(client);
  } finally { await client.query("ROLLBACK"); client.release(); }
}

async function asRole(client: PoolClient, role: UserRole): Promise<void> {
  await client.query("SET LOCAL ROLE authenticated");
  await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users[role]]);
}

for (const [role, visible] of [["tripulacion", true], ["gestor_cama", false], ["operadora", true]] as const) {
  test(`${role} reads only the authorized FAT milestones`, () => transaction(async (client) => {
    await asRole(client, role);
    const { rows } = await client.query("SELECT id FROM public.hito_atencion WHERE id = $1", [hitoId]);
    expect(rows).toEqual(visible ? [{ id: hitoId }] : []);
  }));
}

test("crew cannot read milestones of an unassigned attention", () => transaction(async (client) => {
  await client.query("DELETE FROM public.tripulante_atencion WHERE atencion_id = $1", [fixtures.attentionIds[0]]);
  await asRole(client, "tripulacion");
  const { rows } = await client.query("SELECT id FROM public.hito_atencion WHERE id = $1", [hitoId]);
  expect(rows).toEqual([]);
}));

const checklists = [
  {
    insert: "INSERT INTO public.documento_atencion (atencion_id, documento_tipo_id) VALUES ($1, 30001)",
    remove: "DELETE FROM public.documento_atencion WHERE atencion_id = $1 AND documento_tipo_id = 30001",
    update: "UPDATE public.documento_atencion SET documento_tipo_id = 30001 WHERE atencion_id = $1",
    name: "documento",
  },
  {
    insert: "INSERT INTO public.preparacion_atencion (atencion_id, preparacion_tipo_id) VALUES ($1, 30015)",
    remove: "DELETE FROM public.preparacion_atencion WHERE atencion_id = $1 AND preparacion_tipo_id = 30015",
    update: "UPDATE public.preparacion_atencion SET preparacion_tipo_id = 30015 WHERE atencion_id = $1",
    name: "preparacion",
  },
];

for (const checklist of checklists) {
  test(`assigned crew inserts and deletes ${checklist.name}`, () => transaction(async (client) => {
    await asRole(client, "tripulacion");
    expect((await client.query(checklist.insert, [fixtures.attentionIds[0]])).rowCount).toBe(1);
    expect((await client.query(checklist.remove, [fixtures.attentionIds[0]])).rowCount).toBe(1);
  }));

  for (const [role, attentionIndex] of [["tripulacion", 1], ["gestor_cama", 0], ["operadora", 0]] as const) {
    test(`${role} cannot insert unauthorized ${checklist.name} (${attentionIndex})`, () => transaction(async (client) => {
      await asRole(client, role);
      await expect(client.query(checklist.insert, [fixtures.attentionIds[attentionIndex]]))
        .rejects.toMatchObject({ code: "42501" });
    }));
  }

  for (const role of USER_ROLES) {
    test(`${role} cannot update ${checklist.name}`, () => transaction(async (client) => {
      await client.query(checklist.insert, [fixtures.attentionIds[0]]);
      await asRole(client, role);
      try {
        expect((await client.query(checklist.update, [fixtures.attentionIds[0]])).rowCount).toBe(0);
      } catch (error) { expect(error).toMatchObject({ code: "42501" }); }
    }));
  }
}
