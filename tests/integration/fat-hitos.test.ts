import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { MILESTONE_TYPES } from "../../src/db/enums";
import { aplicarMigraciones, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

type DbError = { code: string; message: string };
type Milestone = { id: number; codigo: string; orden: number };
type Context = { client: PoolClient; attention: string; dispatchEvent: string; milestones: Milestone[] };
const timestamp = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0015-4000-8000-000000000100";
const driverId = "00000000-0015-4000-8000-000000000101";
const hitoId = "00000000-0015-4000-8000-000000000102";
const secondId = "00000000-0015-4000-8000-000000000103";

beforeAll(async () => { await aplicarMigraciones(); await crearUsuariosSinteticos(); });
afterAll(async () => { try { await limpiar(); } finally { await pool.end(); } });

async function asUser(client: PoolClient, input: { user: string; sql: string; values: unknown[] }) {
  await client.query("SAVEPOINT fat_actor");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [input.user]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT fat_actor");
    return { rows: result.rows, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT fat_actor");
    await client.query("RELEASE SAVEPOINT fat_actor");
    return { rows: [], error: error as DbError };
  }
}

async function transaction(action: (context: Context) => Promise<void>, coherent = true): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const types = await client.query<{ id: number }>("SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'");
    await client.query(
      `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, activo, creado_en)
       VALUES ($1, 3, 'Conductor sintético KIN-015', 'Personal sintético', true, $2)`, [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente)
       VALUES (30152, 'B15', 'Base sintética KIN-015', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES (30151, 'K15-001', $1, 30152, 'disponible')`, [types.rows[0].id],
    );
    await client.query(
      `INSERT INTO public.solicitud_traslado
       (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
        paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
       VALUES ($1, $2, 30001, $3, 30001, 30001, $4, 30001, $5, 'programada', $2, $2)`,
      [requestId, timestamp, fixtures.users.operadora, fixtures.patientIds[0], types.rows[0].id],
    );
    const crew = [
      { usuario_id: fixtures.users.tripulacion, funcion: "tango" },
      { usuario_id: driverId, funcion: "charly" },
    ];
    let attention: string;
    if (coherent) {
      const dispatched = await asUser(client, {
        user: fixtures.users.operadora,
        sql: "SELECT * FROM public.despachar_solicitud($1, $2::smallint, $3::jsonb)",
        values: [requestId, 30151, JSON.stringify(crew)],
      });
      expect(dispatched.error).toBeUndefined();
      attention = dispatched.rows[0].id as string;
    } else {
      const result = await client.query<{ id: string }>(
        `INSERT INTO public.atencion_traslado (solicitud_id, movil_id, despachador_id, estado)
         VALUES ($1, 30151, $2, 'despachada') RETURNING id`, [requestId, fixtures.users.operadora],
      );
      attention = result.rows[0].id;
      await client.query(
        `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion)
         VALUES ($1, $2, 'tango'), ($1, $3, 'charly')`, [attention, fixtures.users.tripulacion, driverId],
      );
      await client.query(
        `INSERT INTO public.evento (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
         VALUES ($1, 'atencion', $2, 'fixture', $3, 'sistema', $4, $4)`,
        [secondId, attention, fixtures.users.tripulacion, timestamp],
      );
      const prior = await asUser(client, {
        user: fixtures.users.tripulacion,
        sql: `INSERT INTO public.hito_atencion
          (atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
          SELECT $1, id, $2, $3, $4 FROM public.tipo_hito WHERE codigo = 'despacho'`,
        values: [attention, timestamp, fixtures.users.tripulacion, secondId],
      });
      expect(prior.error).toBeUndefined();
    }
    const prior = await client.query<{ evento_id: string }>(
      "SELECT evento_id FROM public.hito_atencion WHERE atencion_id = $1", [attention],
    );
    const catalog = await client.query<Milestone>(
      "SELECT id, codigo, orden FROM public.tipo_hito WHERE codigo = ANY($1::text[]) ORDER BY orden",
      [MILESTONE_TYPES],
    );
    expect(catalog.rows).toHaveLength(9);
    await action({ client, attention, dispatchEvent: prior.rows[0].evento_id, milestones: catalog.rows });
  } finally { await client.query("ROLLBACK"); client.release(); }
}

function insert(context: Context, input: { code: string; id?: string; user?: string; event?: string; fecha?: string }) {
  return asUser(context.client, {
    user: input.user ?? fixtures.users.tripulacion,
    sql: `INSERT INTO public.hito_atencion
      (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
      VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    values: [input.id ?? hitoId, context.attention,
      context.milestones.find(({ codigo }) => codigo === input.code)?.id ?? 32767,
      input.fecha ?? timestamp, input.user ?? fixtures.users.tripulacion, input.event ?? null],
  });
}

async function snapshot({ client, attention }: Context) {
  const { rows } = await client.query(
    `SELECT a.estado AS atencion, s.estado AS solicitud, m.estado AS movil,
      (SELECT count(*)::int FROM public.hito_atencion WHERE atencion_id = a.id) AS hitos,
      (SELECT count(*)::int FROM public.evento WHERE agregado_id IN (a.id, s.id)) AS eventos
     FROM public.atencion_traslado a JOIN public.solicitud_traslado s ON s.id = a.solicitud_id
     JOIN public.movil m ON m.id = a.movil_id WHERE a.id = $1`, [attention],
  );
  return rows[0];
}

test("rechaza una recepción anterior a la salida sin escribir un hito ni su evento", () =>
  transaction(async (context) => {
    expect((await insert(context, { code: "salida" })).error).toBeUndefined();
    const antes = await snapshot(context);
    const fecha = new Date(Date.parse(timestamp) - 60_000).toISOString();
    const resultado = await insert(context, { code: "recepcion", fecha, id: secondId });
    expect(resultado.error).toMatchObject({ code: "P0001", message: "hito_hora_incoherente" });
    expect(await snapshot(context)).toEqual(antes);
  }));

test("crew records the eight remaining hitos with server events and the device timestamp", () =>
  transaction(async (context) => {
    for (const milestone of context.milestones.slice(1)) {
      const id = `00000000-0015-4000-8000-${String(milestone.orden).padStart(12, "0")}`;
      const result = await insert(context, { code: milestone.codigo, id });
      expect(result.error).toBeUndefined();
      const hito = result.rows[0];
      expect(hito.ocurrido_en.toISOString()).toBe(timestamp);
      const event = await context.client.query("SELECT * FROM public.evento WHERE id = $1", [hito.evento_id]);
      expect(event.rows[0]).toMatchObject({
        agregado: "atencion", agregado_id: context.attention, tipo: `hito_${milestone.codigo}`,
        datos: { tipo_hito: milestone.codigo }, actor_id: fixtures.users.tripulacion, origen: "pwa",
        ocurrido_en: new Date(timestamp), recibido_en: expect.any(Date),
      });
      const expected = milestone.orden < 6 ? "en_curso" : "entregada";
      // Fig. 9: `disponible` libera el móvil antes del cierre (D-106).
      const movil = milestone.codigo === "disponible" ? "disponible" : "despachado";
      expect(await snapshot(context)).toMatchObject({ atencion: expected, solicitud: expected, movil });
    }
    const changes = await context.client.query(
      `SELECT tipo, estado_anterior, estado_nuevo FROM public.evento
       WHERE agregado = 'solicitud_traslado' AND agregado_id = $1
         AND tipo IN ('hito_salida', 'registrar_entrega') ORDER BY tipo`, [requestId],
    );
    expect(changes.rows).toEqual([
      { tipo: "hito_salida", estado_anterior: "despachada", estado_nuevo: "en_curso" },
      { tipo: "registrar_entrega", estado_anterior: "en_curso", estado_nuevo: "entregada" },
    ]);
    expect(await snapshot(context)).toMatchObject({ atencion: "entregada", solicitud: "entregada", hitos: 9 });
  }));

test("D-83 replaces an evento_id supplied by the client", () => transaction(async (context) => {
  const result = await insert(context, { code: "salida", event: context.dispatchEvent });
  expect(result.error).toBeUndefined();
  expect(result.rows[0].evento_id).not.toBe(context.dispatchEvent);
}));

test("CP-06 rejects entrega before llegada without effects", () => transaction(async (context) => {
  const transporteId = "00000000-0015-4000-8000-000000000106";
  for (const [codigo, id] of [["salida", hitoId], ["recepcion", secondId], ["transporte", transporteId]]) {
    expect((await insert(context, { code: codigo, id })).error).toBeUndefined();
  }
  const before = await snapshot(context);
  expect(before).toMatchObject({ atencion: "en_curso", solicitud: "en_curso", hitos: 4 });
  const entrega = { code: "entrega", id: "00000000-0015-4000-8000-000000000105" };
  const result = await insert(context, entrega);
  expect(result.error).toMatchObject({ code: "P0001", message: "hito_fuera_de_orden" });
  expect(await snapshot(context)).toEqual(before);

  const llegada = { code: "llegada", id: "00000000-0015-4000-8000-000000000104" };
  expect((await insert(context, llegada)).error).toBeUndefined();
  expect((await insert(context, entrega)).error).toBeUndefined();
  expect(await snapshot(context)).toMatchObject({ atencion: "entregada", solicitud: "entregada", hitos: 6 });
}));

test("crew direct despacho is not exempt and is rejected as a duplicate", () => transaction(async (context) => {
  const before = await snapshot(context);
  const result = await insert(context, { code: "despacho", event: context.dispatchEvent });
  expect(result.error).toMatchObject({ code: "P0001", message: "hito_duplicado" });
  expect(await snapshot(context)).toEqual(before);
}));

test("a duplicate milestone type is rejected without effects", () => transaction(async (context) => {
  expect((await insert(context, { code: "salida", event: context.dispatchEvent })).error).toBeUndefined();
  const before = await snapshot(context);
  const result = await insert(context, { code: "salida", id: secondId, event: context.dispatchEvent });
  expect(result.error).toMatchObject({ code: "P0001", message: "hito_duplicado" });
  expect(await snapshot(context)).toEqual(before);
}));

test("a repeated device hito id and type returns hito_duplicado without effects", () => transaction(async (context) => {
  expect((await insert(context, { code: "salida", event: context.dispatchEvent })).error).toBeUndefined();
  const before = await snapshot(context);
  const result = await insert(context, { code: "salida", event: context.dispatchEvent });
  expect(result.error).toMatchObject({ code: "P0001", message: "hito_duplicado" });
  expect(await snapshot(context)).toEqual(before);
}));

test("a repeated device id with the next type still conflicts without effects", () => transaction(async (context) => {
  expect((await insert(context, { code: "salida", event: context.dispatchEvent })).error).toBeUndefined();
  const before = await snapshot(context);
  const result = await insert(context, { code: "recepcion", event: context.dispatchEvent });
  expect(result.error).toMatchObject({ code: "23505" });
  expect(await snapshot(context)).toEqual(before);
}));

test("closed attentions reject hitos without effects", () => transaction(async (context) => {
  await context.client.query(
    "UPDATE public.atencion_traslado SET estado = 'cerrada' WHERE id = $1", [context.attention],
  );
  const before = await snapshot(context);
  const result = await insert(context, { code: "salida", event: context.dispatchEvent });
  expect(result.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
  expect(await snapshot(context)).toEqual(before);
}));

for (const role of ["operadora", "unassigned"] as const) {
  test(`${role} cannot insert hitos`, () => transaction(async (context) => {
    if (role === "unassigned") {
      await context.client.query(
        "DELETE FROM public.tripulante_atencion WHERE atencion_id = $1", [context.attention],
      );
    }
    const before = await snapshot(context);
    const user = role === "operadora" ? fixtures.users.operadora : fixtures.users.tripulacion;
    const result = await insert(context, { code: "salida", user, event: context.dispatchEvent });
    expect(result.error).toMatchObject({ code: "42501" });
    expect(await snapshot(context)).toEqual(before);
  }));
}

test("an unknown milestone type is rejected with a foreign-key error", () => transaction(async (context) => {
  const before = await snapshot(context);
  const result = await insert(context, { code: "missing", event: context.dispatchEvent });
  expect(result.error).toMatchObject({ code: "23503" });
  expect(await snapshot(context)).toEqual(before);
}));

test("an inconsistent request state rolls back the hito, events and attention change", () =>
  transaction(async (context) => {
    const before = await snapshot(context);
    const result = await insert(context, { code: "salida", event: context.dispatchEvent });
    expect(result.error).toMatchObject({ code: "P0001", message: "estado_invalido" });
    expect(await snapshot(context)).toEqual(before);
  }, false));
