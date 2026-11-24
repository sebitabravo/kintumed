import { describe, expect, it } from "vitest";

const first = { id: "9dd84005-3ec8-49f3-9ece-9a86f345c160", folio: 6001 };
const second = { id: "1e7770d9-6299-4ea5-9cb5-8f25883a8c73", folio: 6002 };

describe("KIN-031", () => {
  it("solo acepta bucle local o un origen HTTPS dedicado a staging", async () => {
    const { resolveOrigin } = await import("./destino.mjs");
    expect(resolveOrigin({})).toBe("http://localhost:4321");
    expect(resolveOrigin({ K6_BASE_URL: "http://127.0.0.1:4322/" })).toBe("http://127.0.0.1:4322");
    expect(() => resolveOrigin({ K6_BASE_URL: "https://app.example.test" })).toThrow("loopback");
    expect(() => resolveOrigin({ K6_ENV: "prod" })).toThrow("local o staging");
    expect(() => resolveOrigin({ K6_ENV: "staging", K6_BASE_URL: "https://app.example.test" })).toThrow();
    expect(() => resolveOrigin({ K6_ENV: "staging", K6_STAGING_ORIGIN: "http://staging.example.test" })).toThrow();
    expect(resolveOrigin({ K6_ENV: "staging", K6_STAGING_ORIGIN: "https://staging.example.test" }))
      .toBe("https://staging.example.test");
  });

  it("rechaza una página que no coincida con el fixture completo o incluya filas ajenas", async () => {
    const { listMatches } = await import("./contrato.js");
    const body = { pagina: 1, total: 200, filas: [first, second] };
    const expected = { page: 1, total: 200, rows: [first, second] };
    expect(listMatches(body, expected)).toBe(true);
    expect(listMatches({ ...body, total: 201 }, expected)).toBe(false);
    expect(listMatches({ ...body, pagina: 2 }, expected)).toBe(false);
    expect(listMatches({ ...body, filas: [first, first] }, expected)).toBe(false);
    expect(listMatches({ ...body, filas: [first] }, expected)).toBe(false);
    expect(listMatches(null, expected)).toBe(false);
  });

  it("no confunde un HTML de login, el error SSR o un folio distinto con un detalle válido", async () => {
    const { detailMatches } = await import("./contrato.js");
    const detail = '<section aria-label="Datos de la solicitud"><p>N.º 6001</p></section>';
    expect(detailMatches(detail, first.folio)).toBe(true);
    expect(detailMatches(detail.replace("6001", "60010"), first.folio)).toBe(false);
    expect(detailMatches("<form>Iniciar sesión</form>", first.folio)).toBe(false);
    expect(detailMatches(`${detail}<p>No se pudo cargar la solicitud.</p>`, first.folio)).toBe(false);
  });

  it("formatea el reporte con metadatos, valores medidos y resultado de umbrales", async () => {
    const { renderSummary } = await import("./contrato.js");
    const report = renderSummary({
      date: "2026-10-30T01:02:03.000Z",
      env: "local",
      seed: "20260302",
      commit: "abcdef0",
      metrics: {
        http_req_duration: { values: { "p(95)": 1999.99 } },
        http_req_failed: { values: { rate: 0 } },
        http_reqs: { values: { count: 120 } },
        checks: { values: { rate: 1 } },
      },
    });
    expect(report).toContain("2026-10-30T01:02:03.000Z");
    expect(report).toContain("`local`");
    expect(report).toContain("`20260302`");
    expect(report).toContain("`abcdef0`");
    expect(report).toContain("1999.99 ms | Cumple");
    expect(report).toContain("0 % | Cumple");
    expect(report).toContain("120 | Cumple");
    expect(report).toContain("100 % | Cumple");
  });
});
