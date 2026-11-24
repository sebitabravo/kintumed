const budgets = [
  { metric: "performance", source: "categories", key: "performance", limit: 0.85 },
  { metric: "accessibility", source: "categories", key: "accessibility", limit: 0.95 },
  { metric: "best-practices", source: "categories", key: "best-practices", limit: 0.90 },
  { metric: "LCP", source: "audits", key: "largest-contentful-paint", limit: 2500 },
  { metric: "CLS", source: "audits", key: "cumulative-layout-shift", limit: 0.1 },
  { metric: "TBT", source: "audits", key: "total-blocking-time", limit: 300 },
];

/**
 * @param {{
 *   categories?: Record<string, { score?: unknown }>,
 *   audits?: Record<string, { numericValue?: unknown }>
 * } | null | undefined} report
 */
export function evaluateBudgets(report) {
  const rows = budgets.map(({ metric, source, key, limit }) => {
    const isScore = source === "categories";
    const raw = isScore ? report?.categories?.[key]?.score : report?.audits?.[key]?.numericValue;
    const valid = typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && (!isScore || raw <= 1);
    const pass = valid && (isScore ? raw >= limit : raw <= limit);
    return { metric, value: valid ? raw : null, limit, operator: isScore ? ">=" : "<=", pass };
  });
  return { pass: rows.every((row) => row.pass), rows };
}
