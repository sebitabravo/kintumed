export const TOTAL = 200;

export const thresholds = {
  http_req_duration: ["p(95)<2000"],
  http_req_failed: ["rate==0"],
  checks: ["rate==1"],
  http_reqs: ["count>0"],
  iterations: [`count>=${TOTAL}`],
};

/** @typedef {{ id: string, folio: number }} Row */
/** @param {any} body @param {{ page: number, total: number, rows: Row[] }} expected */
export function listMatches(body, { page, total, rows }) {
  return body?.pagina === page && body.total === total && Array.isArray(body.filas) &&
    body.filas.length === rows.length &&
    rows.every(({ id, folio }, index) => body.filas[index]?.id === id && body.filas[index]?.folio === folio);
}

/** @param {unknown} body @param {number} folio */
export function detailMatches(body, folio) {
  // La vista SSR devuelve 200 incluso si falla una consulta de catálogos.
  return typeof body === "string" && body.includes('aria-label="Datos de la solicitud"') &&
    new RegExp(`N\\.º\\s+${folio}(?!\\d)`).test(body) && !body.includes("No se pudo cargar la solicitud.");
}

/** @typedef {Record<string, { values: Record<string, number> }>} Metrics */
/** @param {{ date: string, env: string, seed: string, commit: string, metrics: Metrics }} report */
export function renderSummary({ date, env, seed, commit, metrics }) {
  const p95 = metrics.http_req_duration?.values["p(95)"];
  const failed = metrics.http_req_failed?.values.rate;
  const checks = metrics.checks?.values.rate;
  const requests = metrics.http_reqs?.values.count;
  const iterations = metrics.iterations?.values.count;
  // El escenario recibe el origen validado del runner en K6_BASE_URL.
  const origin = env === "produccion" && typeof __ENV !== "undefined" ? __ENV.K6_BASE_URL : undefined;

  return [
    "",
    `### Corrida KIN-031 · ${date}`,
    "",
    `- Ambiente: \`${env}\``,
    ...(origin ? [`- Origen medido: \`${origin}\``] : []),
    `- Semilla KIN-006: \`${seed}\` (${TOTAL} solicitudes)`,
    `- Commit: \`${commit}\``,
    "- Escenario: 50 VUs constantes, 10 min; bandeja y detalle SSR.",
    "",
    "| Métrica | Umbral | Resultado | Evaluación |",
    "| --- | --- | ---: | --- |",
    metricRow("Duración HTTP p95", "< 2000 ms", p95, (n) => n < 2000, (n) => `${n} ms`),
    metricRow("Fallos HTTP", "= 0 %", failed, (n) => n === 0, percent),
    metricRow("Checks válidos", "= 100 %", checks, (n) => n === 1, percent),
    metricRow("Peticiones HTTP", "> 0", requests, (n) => n > 0),
    metricRow("Iteraciones completas", `≥ ${TOTAL}`, iterations, (n) => n >= TOTAL),
    "",
  ].join("\n");
}

/** @param {number} rate */
const percent = (rate) => `${Number((rate * 100).toPrecision(8))} %`;

/**
 * @param {string} name @param {string} target @param {number | undefined} value
 * @param {(value: number) => boolean} passes @param {(value: number) => string} format
 */
function metricRow(name, target, value, passes, format = String) {
  if (value === undefined) return `| ${name} | ${target} | Sin muestra | No evaluado |`;
  return `| ${name} | ${target} | ${format(value)} | ${passes(value) ? "Cumple" : "No cumple"} |`;
}
