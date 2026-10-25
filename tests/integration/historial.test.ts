import { afterAll, beforeAll, expect, test } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { generarCasos } from "../../scripts/seed/generar-casos";
import { cargarHistorialSolicitud } from "../../src/lib/supabase/historial";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearSesionSintetica,
  crearUsuariosSinteticos,
  fixtures,
  LOCAL_ANON_KEY,
  LOCAL_API_URL,
  limpiar,
  pool,
} from "./_bootstrap";

const EVENTOS = [
  "00000000-0000-4000-8000-000000001101",
  "00000000-0000-4000-8000-000000001102",
  "00000000-0000-4000-8000-000000001103",
  "00000000-0000-4000-8000-000000001104",
  "00000000-0000-4000-8000-000000001105",
] as const;
const OTRO_EVENTO = "00000000-0000-4000-8000-000000001106";
let setupError: unknown;
const CASOS = generarCasos();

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

test("carga por PostgREST y muestra actor_id cuando RLS oculta el nombre", async () => {
  assertSetupReady(setupError);
  const solicitud = CASOS.solicitudes[0]!;
  const atencion = CASOS.atenciones.find((fila) => fila.solicitudId === solicitud.id);
  const eventosEsperados = CASOS.eventos
    .filter((evento) => evento.agregadoId === solicitud.id || evento.agregadoId === atencion?.id)
    .sort((a, b) =>
      a.ocurridoEn.localeCompare(b.ocurridoEn) ||
      a.recibidoEn.localeCompare(b.recibidoEn) ||
      a.id.localeCompare(b.id),
    );
  const token = await crearSesionSintetica("operadora");
  const supabase = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const resultado = await cargarHistorialSolicitud(supabase, solicitud.id);

  expect(resultado.ok).toBe(true);
  if (!resultado.ok) throw new Error("Se esperaba cargar el historial desde Supabase local.");
  expect(resultado.historial.entradas).toHaveLength(eventosEsperados.length);
  expect(resultado.historial.entradas.map((entrada) => entrada.actor)).toEqual(
    eventosEsperados.map((evento) => evento.actorId),
  );
  expect(resultado.historial.entradas.every((entrada) => entrada.resultado.trim().length > 0)).toBe(true);
});

test("jefatura reconstruye el orden del historial y no puede mutar eventos", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  const solicitudId = fixtures.requestIds[0];
  const atencionId = fixtures.attentionIds[0];
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO public.evento
        (id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo, actor_id, origen,
         ocurrido_en, recibido_en)
       VALUES
        ($1, 'solicitud_traslado', $6, 'test_historial', NULL, NULL, $7, 'web', $8, $9),
        ($2, 'solicitud_traslado', $6, 'test_historial', NULL, NULL, $7, 'web', $8, $10),
        ($3, 'solicitud_traslado', $6, 'test_historial', NULL, NULL, $7, 'web', $11, $12),
        ($4, 'solicitud_traslado', $6, 'test_historial', NULL, NULL, $7, 'web', $8, $10),
        ($5, 'atencion', $13, 'test_hito', NULL, NULL, $18, 'web', $14, $15),
        ($16, 'solicitud_traslado', $17, 'test_otro', NULL, NULL, $19, 'web', $8, $10)`,
      [
        EVENTOS[2], EVENTOS[1], EVENTOS[3], EVENTOS[0], EVENTOS[4], solicitudId,
        fixtures.users.operadora, "2026-10-20T12:00:00.000Z", "2026-10-20T12:00:03.000Z",
        "2026-10-20T12:00:02.000Z", "2026-10-20T12:00:01.000Z", "2026-10-20T11:59:59.000Z",
        atencionId, "2026-10-20T12:00:03.000Z", "2026-10-20T12:00:03.000Z", OTRO_EVENTO,
        fixtures.requestIds[1], fixtures.users.tripulacion, fixtures.users.auditor,
      ],
    );

    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [fixtures.users.jefatura]);
    const historial = await client.query<{ id: string }>(
      `SELECT e.id::text AS id
       FROM public.evento AS e
       WHERE e.agregado_id = ANY($1::uuid[])
         AND e.agregado IN ('solicitud_traslado', 'solicitud', 'atencion')
       ORDER BY e.ocurrido_en ASC, e.recibido_en ASC, e.id ASC`,
      [[solicitudId, atencionId]],
    );
    expect(historial.rows.map((fila) => fila.id)).toEqual([...EVENTOS.slice(0, 4), EVENTOS[4]]);

    const update = await client.query("UPDATE public.evento SET tipo = 'editado' WHERE id = $1", [EVENTOS[0]]);
    const deletion = await client.query("DELETE FROM public.evento WHERE id = $1", [EVENTOS[0]]);
    expect(update.rowCount).toBe(0);
    expect(deletion.rowCount).toBe(0);

    await client.query("RESET ROLE");
    const intacto = await client.query<{ id: string; tipo: string }>(
      "SELECT id::text AS id, tipo FROM public.evento WHERE id = $1",
      [EVENTOS[0]],
    );
    const auditoria = await client.query<{ accion: string; resultado: string }>(
      `SELECT accion, resultado FROM public.auditoria_acceso
       WHERE usuario_id = $1 AND recurso = 'evento'
         AND accion IN ('evento_update', 'evento_delete')
       ORDER BY accion`,
      [fixtures.users.jefatura],
    );
    expect(intacto.rows).toEqual([{ id: EVENTOS[0], tipo: "test_historial" }]);
    expect(auditoria.rows).toEqual([
      { accion: "evento_delete", resultado: "rechazo" },
      { accion: "evento_update", resultado: "rechazo" },
    ]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
