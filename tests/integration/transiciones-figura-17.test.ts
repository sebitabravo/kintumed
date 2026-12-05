import { afterAll, beforeAll, expect, test } from "vitest";
import { aplicarMigraciones, assertSetupReady, pool } from "./_bootstrap";

const STATES = [
  "registrada",
  "en_gestion_cama",
  "programada",
  "despachada",
  "en_curso",
  "entregada",
  "cerrada",
  "suspendida",
  "rechazada",
] as const;

const ALLOWED_TRANSITIONS = [
  { from: "registrada", to: "en_gestion_cama", event: "evaluar" },
  { from: "registrada", to: "programada", event: "programar" },
  { from: "registrada", to: "rechazada", event: "rechazar" },
  { from: "en_gestion_cama", to: "programada", event: "cama_confirmada" },
  { from: "en_gestion_cama", to: "suspendida", event: "suspender" },
  { from: "programada", to: "despachada", event: "asignar_movil" },
  { from: "programada", to: "suspendida", event: "suspender" },
  { from: "despachada", to: "en_curso", event: "hito_salida" },
  { from: "despachada", to: "suspendida", event: "suspender" },
  { from: "en_curso", to: "entregada", event: "registrar_entrega" },
  { from: "en_curso", to: "suspendida", event: "suspender" },
  { from: "entregada", to: "cerrada", event: "cerrar" },
] as const;

const ACTOR_ID = "00000000-0000-4000-8000-000000003201";
const PATIENT_ID_PREFIX = "00000000-0000-4000-8000-000000003";
const REQUEST_ID_PREFIX = "00000000-0000-4000-8000-000000004";
const FIXTURE_BASE = 32701;
const FIXTURE_TIMESTAMP = "2026-01-01T12:00:00.000Z";

type TransitionError = { code?: string; message?: string };
type EventRow = {
  agregado: string;
  agregado_id: string;
  tipo: string;
  estado_anterior: string;
  estado_nuevo: string;
  actor_id: string;
  ocurrido_en: Date;
};

let setupError: unknown;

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

function uuid(prefix: string, suffix: number): string {
  return `${prefix}${suffix.toString().padStart(3, "0")}`;
}

test("matches Figura 17 states, allowed transitions, and event invariants", async () => {
  assertSetupReady(setupError);
  const client = await pool.connect();
  const allowedByPair = new Map(
    ALLOWED_TRANSITIONS.map((transition) => [`${transition.from}->${transition.to}`, transition]),
  );
  const missingAllowed: string[] = [];
  const unexpectedAllowed: string[] = [];
  const badEvents: Array<{ pair: string; events: EventRow[] }> = [];
  const badRejections: Array<{
    pair: string;
    error: TransitionError | undefined;
    state: string | undefined;
    events: number;
  }> = [];

  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO public.usuario (id, rol_id, nombre_visible, cargo, activo, creado_en)
       VALUES ($1, 1, 'Operadora sintética Figura 17', 'Personal de prueba', TRUE, $2)`,
      [ACTOR_ID, FIXTURE_TIMESTAMP],
    );
    await client.query(
      `INSERT INTO public.via_ingreso (id, nombre) VALUES ($1, 'Vía sintética Figura 17')`,
      [FIXTURE_BASE],
    );
    await client.query(
      `INSERT INTO public.servicio (id, recinto_id, nombre) VALUES ($1, 9001, 'Servicio sintético Figura 17')`,
      [FIXTURE_BASE],
    );

    for (let index = 0; index < STATES.length * STATES.length; index += 1) {
      const from = STATES[Math.floor(index / STATES.length)];
      const to = STATES[index % STATES.length];
      const pair = `${from}->${to}`;
      const requestId = uuid(REQUEST_ID_PREFIX, index + 1);
      const patientId = uuid(PATIENT_ID_PREFIX, index + 1);
      const code = `PAC-${String(FIXTURE_BASE + index).padStart(5, "0")}`;

      await client.query("SAVEPOINT transition_case");
      await client.query(
        `INSERT INTO public.paciente (id, codigo_sintetico, es_sintetico, prevision, edad)
         VALUES ($1, $2, TRUE, 'sintética', 40)`,
        [patientId, code],
      );
      // Los datos de entrada dependen del par (KIN-010): derivar a cama exige clave que requiera cama
      // y programar exige `programada_para`, en cualquier ruta. Con una sola clave y sin fecha, esos
      // dos pares serían transiciones que la máquina no admite y el test afirmaría un hueco.
      await client.query(
        `INSERT INTO public.solicitud_traslado
          (id, folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id,
           paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, motivo_suspension_id, creada_en,
           destino_final_id, programada_para)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 9001, 9001, $9, $10, $3, $11, $12)`,
        [
          requestId,
          32701 + index,
          FIXTURE_TIMESTAMP,
          FIXTURE_BASE,
          ACTOR_ID,
          pair === "registrada->en_gestion_cama" ? 4 : 6,
          FIXTURE_BASE,
          patientId,
          from,
          9001,
          pair === "en_gestion_cama->programada" ? 9001 : null,
          // RF-25 (00051): el despacho exige la fecha de programación, igual que `programar`.
          pair === "registrada->programada" || pair === "programada->despachada" ? FIXTURE_TIMESTAMP : null,
        ],
      );

      if (pair === "en_gestion_cama->programada") {
        // La guarda de BD (KIN-009) exige una cama aceptada para el destino final antes de programar.
        await client.query(
          `INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
           VALUES ($1, 9001, $2, 'Cargo sintético', 'aceptada', $3)`,
          [requestId, FIXTURE_TIMESTAMP, ACTOR_ID],
        );
      }

      if (pair === "en_gestion_cama->suspendida") {
        // La suspensión por cupo exige al menos un intento de cama (D-48, guarda de BD).
        await client.query(
          `INSERT INTO public.intento_cama (solicitud_id, recinto_id, consultado_en, receptor_cargo, resultado, gestor_id)
           VALUES ($1, 9001, $2, 'Cargo sintético', 'rechazada', $3)`,
          [requestId, FIXTURE_TIMESTAMP, ACTOR_ID],
        );
      }

      // Clave 6 y motivo válido evitan guardas de dominio ajenas a este contrato de transiciones.
      await client.query("SET LOCAL ROLE authenticated");
      await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [ACTOR_ID]);
      const baseline = await client.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM public.evento WHERE agregado_id = $1",
        [requestId],
      );
      if (pair === "registrada->rechazada") {
        // El rechazo sin motivo está bloqueado (CU-04); el id del motivo llega por la RPC, aquí por el GUC.
        await client.query("SELECT set_config('kin.motivo_rechazo_id', '1', true)");
      }
      if (pair === "programada->despachada") {
        // D-67: `asignar_movil` solo lo escribe despachar_solicitud, que fija este GUC. Esta matriz valida la máquina
        // y su evento; la RPC tiene sus pruebas en despacho-atomico.test.ts.
        await client.query("SELECT set_config('kin.despacho', 'on', true)");
      }
      await client.query("SAVEPOINT update_attempt");
      // D-106: `cerrar` solo lo escribe el sync (SECURITY DEFINER). El UPDATE directo de un rol cliente se rechaza
      // en cierre-atencion.test.ts; aquí se valida la máquina y su evento con el dueño de la tabla.
      // D-121 (00068): igual para `hito_salida` y `registrar_entrega`, que escriben los triggers del hito y la
      // entrega; el rechazo del UPDATE directo está en ataques-rls.test.ts.
      const comoDueno = ["entregada->cerrada", "despachada->en_curso", "en_curso->entregada"].includes(pair);
      if (comoDueno) await client.query("RESET ROLE");
      let error: TransitionError | undefined;
      try {
        await client.query("UPDATE public.solicitud_traslado SET estado = $1 WHERE id = $2", [to, requestId]);
      } catch (caught) {
        error = caught as TransitionError;
      }
      if (comoDueno && !error) await client.query("SET LOCAL ROLE authenticated");

      const expected = allowedByPair.get(pair);
      if (from === to) {
        if (error) await client.query("ROLLBACK TO SAVEPOINT update_attempt");
        const state = await client.query<{ estado: string }>(
          "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
          [requestId],
        );
        const events = await client.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM public.evento WHERE agregado_id = $1",
          [requestId],
        );
        if (
          error ||
          state.rows[0]?.estado !== from ||
          events.rows[0]?.count !== baseline.rows[0]?.count
        ) {
          badRejections.push({ pair, error, state: state.rows[0]?.estado, events: events.rows[0]?.count ?? -1 });
        }
        if (!error) await client.query("ROLLBACK TO SAVEPOINT update_attempt");
      } else if (expected) {
        if (error) {
          missingAllowed.push(`${pair}: ${error.code ?? "unknown"}/${error.message ?? "unknown"}`);
          await client.query("ROLLBACK TO SAVEPOINT update_attempt");
        }
        const state = await client.query<{ estado: string }>(
          "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
          [requestId],
        );
        const events = await client.query<EventRow>(
          `SELECT agregado, agregado_id, tipo, estado_anterior, estado_nuevo, actor_id, ocurrido_en
           FROM public.evento WHERE agregado_id = $1 ORDER BY ocurrido_en, id`,
          [requestId],
        );
        if (!error && state.rows[0]?.estado !== to) unexpectedAllowed.push(`${pair}: state=${state.rows[0]?.estado}`);
        const eventDelta = events.rows.length - (baseline.rows[0]?.count ?? 0);
        const actualEvent = eventDelta === 1 ? events.rows.at(-1) : undefined;
        if (
          eventDelta !== 1 ||
          actualEvent?.agregado !== "solicitud_traslado" ||
          actualEvent.agregado_id !== requestId ||
          actualEvent.tipo !== expected.event ||
          actualEvent.estado_anterior !== from ||
          actualEvent.estado_nuevo !== to ||
          actualEvent.actor_id !== ACTOR_ID ||
          !(actualEvent.ocurrido_en instanceof Date)
        ) {
          badEvents.push({ pair, events: events.rows });
        }
      } else {
        if (error) await client.query("ROLLBACK TO SAVEPOINT update_attempt");
        else unexpectedAllowed.push(pair);
        const state = await client.query<{ estado: string }>(
          "SELECT estado FROM public.solicitud_traslado WHERE id = $1",
          [requestId],
        );
        const events = await client.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM public.evento WHERE agregado_id = $1",
          [requestId],
        );
        if (
          error?.code !== "P0001" ||
          error.message !== "transicion_invalida" ||
          state.rows[0]?.estado !== from ||
          events.rows[0]?.count !== baseline.rows[0]?.count
        ) {
          badRejections.push({ pair, error, state: state.rows[0]?.estado, events: events.rows[0]?.count ?? -1 });
        }
        if (!error) await client.query("ROLLBACK TO SAVEPOINT update_attempt");
      }

      await client.query("RESET ROLE");
      await client.query("RELEASE SAVEPOINT transition_case");
    }

    expect({
      states: [...STATES],
      allowedTransitionCount: ALLOWED_TRANSITIONS.length,
      rejectedTransitionCount: STATES.length * (STATES.length - 1) - ALLOWED_TRANSITIONS.length,
      identityTransitionCount: STATES.length,
      checkedPairCount: STATES.length * STATES.length,
      missingAllowed,
      unexpectedAllowed,
      badEvents,
      badRejections,
    }).toEqual({
      states: [
        "registrada",
        "en_gestion_cama",
        "programada",
        "despachada",
        "en_curso",
        "entregada",
        "cerrada",
        "suspendida",
        "rechazada",
      ],
      allowedTransitionCount: 12,
      rejectedTransitionCount: 60,
      identityTransitionCount: 9,
      checkedPairCount: 81,
      missingAllowed: [],
      unexpectedAllowed: [],
      badEvents: [],
      badRejections: [],
    });
  } finally {
    try {
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  }
});
