import { check, sleep } from "k6";
import { scenario } from "k6/execution";
import http from "k6/http";
import { TOTAL, detailMatches, listMatches, renderSummary, thresholds } from "./contrato.js";

export const options = {
  scenarios: {
    carga: { executor: "constant-vus", vus: 50, duration: "10m" },
  },
  summaryTrendStats: ["p(95)"],
  thresholds,
};

// Por defecto un 3xx puede contar como éxito, incluso si lleva al login.
http.setResponseCallback(http.expectedStatuses(200));

export function setup() {
  if (!__ENV.K6_BASE_URL || !__ENV.K6_COOKIE || !__ENV.K6_FIXTURE || !__ENV.K6_PAGE_SIZE) {
    throw new Error("Ejecuta pnpm test:k6 con la cookie de la operadora sintética.");
  }
  const fixture = JSON.parse(__ENV.K6_FIXTURE);
  if (fixture.length !== TOTAL) throw new Error(`El fixture KIN-006 debe contener ${TOTAL} solicitudes.`);
  return fixture;
}

export default function (fixture) {
  const index = scenario.iterationInTest % fixture.length;
  const pageSize = Number(__ENV.K6_PAGE_SIZE);
  const start = Math.floor(index / pageSize) * pageSize;
  const page = start / pageSize + 1;
  const base = __ENV.K6_BASE_URL;
  const headers = { Cookie: __ENV.K6_COOKIE };
  const list = http.get(`${base}/api/bandeja?propietario=todas&pagina=${page}`, {
    headers, redirects: 0, tags: { name: "/api/bandeja" },
  });

  let body;
  if (list.status === 200) {
    try {
      body = list.json();
    } catch {
      // Un HTTP 200 con cuerpo inválido también debe incumplir el umbral de checks.
    }
  }
  const rows = fixture.slice(start, start + pageSize);
  const listValid = check(body, {
    "bandeja: 200 y página del fixture": (value) => listMatches(value, { page, total: fixture.length, rows }),
  });
  if (listValid) {
    const { id, folio } = fixture[index];
    const detail = http.get(`${base}/consola/solicitudes/${id}`, {
      headers, redirects: 0, tags: { name: "/consola/solicitudes/:id" },
    });
    check(detail, {
      "detalle: 200 y folio del fixture": (res) => res.status === 200 && detailMatches(res.body, folio),
    });
  }

  sleep(1);
}

export function handleSummary(data) {
  return { stdout: renderSummary({
    date: new Date().toISOString(),
    env: __ENV.K6_ENV,
    seed: __ENV.K6_SEED,
    commit: __ENV.K6_COMMIT,
    metrics: data.metrics,
  }) };
}
