/** @param {unknown} body @param {string[]} ids */
export function loteSyncCompleto(body, ids) {
  if (!esObjeto(body) || !Array.isArray(body.resultados) || body.resultados.length !== ids.length) return false;
  const esperados = new Set(ids);
  for (const resultado of body.resultados) {
    if (
      !esObjeto(resultado) ||
      typeof resultado.id !== "string" ||
      !esperados.delete(resultado.id) ||
      !["aceptado", "duplicado"].includes(resultado.estado)
    ) return false;
  }
  return esperados.size === 0;
}

/** @param {number} status @param {unknown} body */
export function rechazoSyncControlado(status, body) {
  return (status === 429 || status === 503) &&
    esObjeto(body) &&
    typeof body.error === "string" &&
    /^[a-z][a-z0-9_]{0,39}$/u.test(body.error);
}

/** @param {unknown} valor @returns {valor is Record<string, unknown>} */
function esObjeto(valor) {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/** @param {unknown} body */
export function renderSyncSummary({ date, env, origin, commit, events, metrics }) {
  const controlled = metrics.sync_rechazos_controlados?.values.rate;
  const unexpected = metrics.sync_respuestas_inesperadas?.values.rate;
  const finalReplay = metrics.sync_replay_final?.values.rate;
  const p95 = metrics.http_req_duration?.values["p(95)"];
  const requests = metrics.http_reqs?.values.count;
  const failed = metrics.http_req_failed?.values.rate;
  return [
    "",
    `### Estrés de /api/sync · ${date}`,
    "",
    `- Ambiente: \`${env}\``,
    ...(env === "produccion" && origin ? [`- Origen medido: \`${origin}\``] : []),
    `- Commit: \`${commit}\``,
    `- Eventos sintéticos en el lote idempotente: \`${events}\``,
    "- Escenario: rampa acotada de 1 a 150 VUs; aborta ante respuestas inesperadas y repite el lote al finalizar.",
    "- Solo cuentan estados `aceptado` o `duplicado`; `en_revision` invalida el lote.",
    "",
    "| Métrica | Resultado |",
    "| --- | ---: |",
    summaryRow("P95 HTTP (ms)", p95),
    summaryRow("Peticiones HTTP", requests),
    summaryRow("Rechazos 429/503 bien formados", percent(controlled)),
    summaryRow("Respuestas inesperadas", percent(unexpected)),
    summaryRow("Lote recuperado al terminar", percent(finalReplay)),
    summaryRow("Fallos HTTP fuera de 200/429/503", percent(failed)),
    "",
  ].join("\n");
}

/** @param {string} label @param {number | undefined | string} value */
function summaryRow(label, value) {
  return `| ${label} | ${value === undefined ? "Sin muestra" : String(value)} |`;
}

/** @param {number | undefined} value */
function percent(value) {
  return value === undefined ? undefined : `${Number((value * 100).toPrecision(8))} %`;
}
