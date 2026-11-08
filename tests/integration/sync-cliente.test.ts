import type { APIContext } from "astro";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { crearEventoCola } from "../../src/lib/sync/cola";
import { crearTransporteHttp } from "../../src/lib/sync/adaptadores/transporte-http";
import { crearSincronizador } from "../../src/lib/sync/sincronizador";
import { POST as postSync } from "../../src/pages/api/sync";
import { crearAlmacenMemoria } from "../support/almacen-memoria";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearUsuariosSinteticos,
  fixtures,
  limpiar,
  pool,
} from "./_bootstrap";

type DbError = { code?: string; message?: string };

const timestamp = "2026-01-01T12:30:00.000Z";
const requestId = "00000000-0018-4000-8000-000000000900";
const driverId = "00000000-0018-4000-8000-000000000901";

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

async function asUser(
  client: PoolClient,
  input: { user: string; sql: string; values: unknown[] },
) {
  await client.query("SAVEPOINT sync_actor");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [input.user]);
    const result = await client.query(input.sql, input.values);
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT sync_actor");
    return { rows: result.rows, error: undefined as DbError | undefined };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT sync_actor");
    await client.query("RELEASE SAVEPOINT sync_actor");
    return { rows: [], error: error as DbError };
  }
}

test("el sincronizador real aísla eventos rechazados (409 y 403) y liquida el válido contra Postgres", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const types = await client.query<{ id: number }>(
      "SELECT id FROM public.tipo_movil WHERE codigo = 'ATS'",
    );
    await client.query(
      `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, activo, creado_en)
       VALUES ($1, 3, 'Conductor sintético KIN-018', 'Personal sintético', true, $2)`,
      [driverId, timestamp],
    );
    await client.query(
      `INSERT INTO public.base (id, codigo, nombre, vigente)
       VALUES (30189, 'B19', 'Base sintética KIN-018', true)`,
    );
    await client.query(
      `INSERT INTO public.movil (id, numero, tipo_movil_id, base_id, estado)
       VALUES (30189, 'K18-009', $1, 30189, 'disponible')`,
      [types.rows[0].id],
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
    const dispatched = await asUser(client, {
      user: fixtures.users.operadora,
      sql: "SELECT * FROM public.despachar_solicitud($1, $2::smallint, $3::jsonb)",
      values: [requestId, 30189, JSON.stringify(crew)],
    });
    expect(dispatched.error).toBeUndefined();
    const atencion = dispatched.rows[0].id as string;

    const locals = {
      user: {
        id: fixtures.users.tripulacion,
        email: "kin004-tripulacion@kintumed.test",
        rol: "tripulacion" as const,
      },
      supabase: {
        rpc: async (_fn: string, { p_eventos }: { p_eventos: unknown }) => {
          const res = await asUser(client, {
            user: fixtures.users.tripulacion,
            sql: "SELECT public.sincronizar_eventos($1::jsonb) AS respuesta",
            values: [JSON.stringify(p_eventos)],
          });
          if (res.error) return { data: null, error: res.error };
          return { data: res.rows[0]?.respuesta ?? null, error: null };
        },
      },
    } as unknown as App.Locals;

    const solicitarSync = async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = new URL("http://localhost/api/sync");
      const context = {
        url,
        params: {},
        locals,
        request: new Request(url, {
          method: "POST",
          headers: { Origin: url.origin, "Content-Type": "application/json" },
          body: String(init?.body ?? "{}"),
        }),
      } as unknown as APIContext;
      return (await postSync(context)) as Response;
    };

    const entregaFueraDeOrden = crearEventoCola(
      {
        agregado: "atencion",
        agregadoId: atencion,
        tipo: "hito_entrega",
        datos: { tipoHito: "entrega" },
      },
      {
        usuarioId: fixtures.users.tripulacion,
        ahoraMs: Date.parse(timestamp),
        generarUuid: () => "00000000-0018-4000-8000-000000000911",
      },
    );
    const atencionNoAsignada = crearEventoCola(
      {
        agregado: "atencion",
        agregadoId: fixtures.attentionIds[1],
        tipo: "checklist_marcado",
        datos: { tipo: "preparacion", itemId: 1 },
      },
      {
        usuarioId: fixtures.users.tripulacion,
        ahoraMs: Date.parse(timestamp) + 1_000,
        generarUuid: () => "00000000-0018-4000-8000-000000000912",
      },
    );
    const salidaValida = crearEventoCola(
      {
        agregado: "atencion",
        agregadoId: atencion,
        tipo: "hito_salida",
        datos: { tipoHito: "salida" },
      },
      {
        usuarioId: fixtures.users.tripulacion,
        ahoraMs: Date.parse(timestamp) + 2_000,
        generarUuid: () => "00000000-0018-4000-8000-000000000913",
      },
    );

    const almacen = crearAlmacenMemoria([entregaFueraDeOrden, atencionNoAsignada, salidaValida]);
    const sincronizador = crearSincronizador({
      usuarioId: fixtures.users.tripulacion,
      almacen,
      transporte: crearTransporteHttp({ solicitar: solicitarSync }),
      ahora: () => Date.parse(timestamp) + 3_000,
    });

    await sincronizador.intentar({ inmediato: true });

    const restantes = await almacen.listar();
    expect(restantes.map((e) => ({ id: e.id, estado: e.estado }))).toEqual([
      { id: entregaFueraDeOrden.id, estado: "en_revision" },
      { id: atencionNoAsignada.id, estado: "en_revision" },
    ]);

    const { rows } = await client.query<{ id: string; datos: Record<string, unknown> }>(
      "SELECT id, datos FROM public.evento WHERE id = ANY($1::uuid[])",
      [[entregaFueraDeOrden.id, atencionNoAsignada.id, salidaValida.id]],
    );
    expect(rows).toEqual([{ id: salidaValida.id, datos: { tipo_hito: "salida" } }]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
