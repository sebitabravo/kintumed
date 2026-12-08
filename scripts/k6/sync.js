import { check, sleep } from "k6";
import { Rate } from "k6/metrics";
import http from "k6/http";
import { validarFixtureSync } from "./sync-fixture.mjs";
import { loteSyncCompleto, rechazoSyncControlado, renderSyncSummary } from "./sync-contrato.mjs";

const controlados = new Rate("sync_rechazos_controlados");
const inesperados = new Rate("sync_respuestas_inesperadas");
const replayFinal = new Rate("sync_replay_final");
const ESPERA_REINTENTO = [1, 2, 5, 10];

export const options = {
  scenarios: {
    stress: {
      executor: "ramping-vus",
      startVUs: 1,
      stages: [
        { duration: "30s", target: 5 },
        { duration: "30s", target: 10 },
        { duration: "30s", target: 25 },
        { duration: "30s", target: 50 },
        { duration: "30s", target: 100 },
        { duration: "30s", target: 150 },
        { duration: "30s", target: 0 },
      ],
      gracefulRampDown: "10s",
    },
  },
  summaryTrendStats: ["p(95)"],
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: [{ threshold: "rate==0", abortOnFail: true, delayAbortEval: "10s" }],
    sync_respuestas_inesperadas: [{ threshold: "rate==0", abortOnFail: true, delayAbortEval: "10s" }],
    sync_replay_final: ["rate==1"],
  },
};

// 429/503 se consideran respuestas HTTP esperadas solo para comprobar que el cuerpo sea controlado.
http.setResponseCallback(http.expectedStatuses(200, 429, 503));

export function setup() {
  if (!__ENV.K6_BASE_URL || !__ENV.K6_COOKIE || !__ENV.K6_HITO_ORDEN || !__ENV.K6_SYNC_FIXTURE) {
    throw new Error("Ejecute pnpm test:k6:sync con cookie, catálogo y fixture sintéticas.");
  }
  let parsed;
  let ordenCatalogo;
  try {
    parsed = JSON.parse(__ENV.K6_SYNC_FIXTURE);
    ordenCatalogo = JSON.parse(__ENV.K6_HITO_ORDEN);
  } catch {
    throw new Error("K6_HITO_ORDEN o K6_SYNC_FIXTURE no contiene JSON válido.");
  }
  const fixture = validarFixtureSync(parsed, ordenCatalogo);
  return { ...fixture, ids: fixture.eventos.map(({ id }) => id) };
}

export default function ({ eventos, ids }) {
  const respuesta = enviarLote(eventos);
  const cuerpo = leerJson(respuesta);
  const completo = respuesta.status === 200 && loteSyncCompleto(cuerpo, ids);
  const controlado = rechazoSyncControlado(respuesta.status, cuerpo);
  controlados.add(controlado);
  inesperados.add(!completo && !controlado);
  check(respuesta, {
    "sync: lote completo o rechazo 429/503 controlado": () => completo || controlado,
  });
  sleep(1);
}

export function teardown({ eventos, ids }) {
  let respuesta;
  let completo = false;

  for (const pausa of [0, ...ESPERA_REINTENTO]) {
    if (pausa > 0) sleep(pausa);
    respuesta = enviarLote(eventos);
    if (respuesta.status === 200 && loteSyncCompleto(leerJson(respuesta), ids)) {
      completo = true;
      break;
    }
    if (respuesta.status !== 429 && respuesta.status !== 503) break;
  }

  replayFinal.add(completo);
  check(respuesta, {
    "sync: el replay final confirma todos los eventos": () => completo,
  });
}

/** @param {unknown[]} eventos */
function enviarLote(eventos) {
  return http.post(`${__ENV.K6_BASE_URL}/api/sync`, JSON.stringify({ eventos }), {
    headers: {
      Cookie: __ENV.K6_COOKIE,
      Origin: __ENV.K6_BASE_URL,
      "Content-Type": "application/json",
    },
    redirects: 0,
    tags: { name: "POST /api/sync" },
  });
}

function leerJson(respuesta) {
  try {
    return respuesta.json();
  } catch {
    return null;
  }
}

export function handleSummary(data) {
  const commit = __ENV.K6_COMMIT || "no disponible";
  const fixture = validarFixtureSync(JSON.parse(__ENV.K6_SYNC_FIXTURE), JSON.parse(__ENV.K6_HITO_ORDEN));
  return { stdout: renderSyncSummary({
    date: new Date().toISOString(),
    env: __ENV.K6_ENV,
    origin: __ENV.K6_BASE_URL,
    commit,
    events: fixture.eventos.length,
    metrics: data.metrics,
  }) };
}
