import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { CARE_STATES, MILESTONE_TYPES } from "../../src/db/enums";
import { transicionarHito } from "../../src/lib/estados";
import { aplicarMigraciones, crearUsuariosSinteticos, fixtures, limpiar, pool } from "./_bootstrap";

type Milestone = { id: number; codigo: string; orden: number };
const timestamp = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0015-4000-8000-000000000501";
const attentionId = "00000000-0015-4000-8000-000000000502";
let catalog: Milestone[];

beforeAll(async () => {
  await aplicarMigraciones();
  await crearUsuariosSinteticos();
  catalog = (await pool.query<Milestone>(
    "SELECT id, codigo, orden FROM public.tipo_hito WHERE codigo = ANY($1::text[]) ORDER BY orden",
    [MILESTONE_TYPES],
  )).rows;
  expect(catalog).toHaveLength(9);
});
afterAll(async () => { try { await limpiar(); } finally { await pool.end(); } });

async function fixture(client: PoolClient, state: string, prefix: number) {
  await client.query(
    `INSERT INTO public.solicitud_traslado
     (id, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
      paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, programada_para, creada_en)
     SELECT $1, $2, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
       paciente_id, destino_solicitado_id, tipo_movil_req_id, $3, $2, $2
     FROM public.solicitud_traslado WHERE id = $4`,
    [requestId, timestamp, state, fixtures.requestIds[0]],
  );
  await client.query(
    `INSERT INTO public.atencion_traslado (id, solicitud_id, movil_id, despachador_id, estado)
     SELECT $1, $2, movil_id, despachador_id, $3 FROM public.atencion_traslado WHERE id = $4`,
    [attentionId, requestId, state, fixtures.attentionIds[0]],
  );
  await client.query(
    `INSERT INTO public.tripulante_atencion (atencion_id, usuario_id, funcion) VALUES ($1, $2, 'tango')`,
    [attentionId, fixtures.users.tripulacion],
  );
  for (const milestone of catalog.slice(0, prefix)) {
    const eventId = `00000000-0015-4000-8000-${String(510 + milestone.orden).padStart(12, "0")}`;
    await client.query(
      `INSERT INTO public.evento (id, agregado, agregado_id, tipo, actor_id, origen, ocurrido_en, recibido_en)
       VALUES ($1, 'atencion', $2, 'fixture', $3, 'sistema', $4, $4)`,
      [eventId, attentionId, fixtures.users.tripulacion, timestamp],
    );
    await client.query(
      `INSERT INTO public.hito_atencion (atencion_id, tipo_hito_id, ocurrido_en, registrado_por, evento_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [attentionId, milestone.id, timestamp, fixtures.users.tripulacion, eventId],
    );
  }
}

for (const state of CARE_STATES) {
  for (let prefix = 0; prefix <= MILESTONE_TYPES.length; prefix++) {
    for (const code of MILESTONE_TYPES) {
      test(`parity state=${state}, prefix=${prefix}, proposed=${code}`, async () => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await fixture(client, state, prefix);
          const milestone = catalog.find(({ codigo }) => codigo === code)!;
          const expected = transicionarHito(state, catalog.slice(0, prefix), milestone);
          await client.query("SAVEPOINT proposed_hito");
          let error: { code: string; message: string } | undefined;
          try {
            await client.query("SET LOCAL ROLE authenticated");
            await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users.tripulacion]);
            await client.query(
              `INSERT INTO public.hito_atencion (id, atencion_id, tipo_hito_id, ocurrido_en, registrado_por)
               VALUES ('00000000-0015-4000-8000-000000000599', $1, $2, $3, $4)`,
              [attentionId, milestone.id, timestamp, fixtures.users.tripulacion],
            );
            await client.query("RESET ROLE");
          } catch (caught) {
            error = caught as typeof error;
            await client.query("ROLLBACK TO SAVEPOINT proposed_hito");
          }
          if (expected.ok) {
            expect(error).toBeUndefined();
            const actual = (await client.query(
              `SELECT a.estado AS attention, s.estado AS request FROM public.atencion_traslado a
               JOIN public.solicitud_traslado s ON s.id = a.solicitud_id WHERE a.id = $1`, [attentionId],
            )).rows[0];
            expect(actual).toEqual({ attention: expected.estadoNuevo, request: expected.estadoNuevo });
          } else {
            expect(error).toMatchObject({ code: "P0001", message: expected.razon });
          }
        } finally { await client.query("ROLLBACK"); client.release(); }
      });
    }
  }
}
