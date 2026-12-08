import { describe, expect, it, vi } from "vitest";
import { renderSummary } from "./contrato.js";
import { prepararEntornoK6, resolveOrigin } from "./destino.mjs";

const production = {
  K6_ENV: "produccion",
  K6_PRODUCCION_ORIGIN: "https://app.example.test/",
  K6_PERMITIR_PRODUCCION: "si",
};

const optInError = new Error(
  "Define K6_PERMITIR_PRODUCCION=si: la carga real sobre datos sintéticos puede agotar las cuotas del plan gratuito.",
);

const originError = new Error("Configura un origen válido en K6_PRODUCCION_ORIGIN.");

describe("destino de k6", () => {
  it("no pasa secretos ni opciones no aprobadas al proceso de k6", () => {
    expect(prepararEntornoK6({
      PATH: "/usr/bin",
      TMPDIR: "/tmp",
      LANG: "es_CL.UTF-8",
      SUPABASE_SERVICE_ROLE_KEY: "no-imprimir",
      K6_COOKIE: "cookie-sintetica",
      K6_VUS: "2000",
    })).toEqual({ PATH: "/usr/bin", TMPDIR: "/tmp", LANG: "es_CL.UTF-8" });
  });

  it("rechaza un origen externo en modo local", () => {
    expect(() => resolveOrigin({ K6_ENV: "local", K6_BASE_URL: "https://app.example.test" }))
      .toThrow(new Error("En modo local solo se permiten orígenes HTTP(S) de loopback."));
  });

  it("rechaza staging porque D-124 dejó producción como único entorno remoto", () => {
    expect(() => resolveOrigin({ K6_ENV: "staging", K6_STAGING_ORIGIN: "https://staging.example.test" }))
      .toThrow(new Error("K6_ENV debe ser local o produccion; D-124 descartó staging."));
  });

  it.each([undefined, "", "no", "SI"])("rechaza el permiso de producción %j", (permission) => {
    expect(() => resolveOrigin({ ...production, K6_PERMITIR_PRODUCCION: permission })).toThrow(optInError);
  });

  it("advierte del riesgo si faltan ambas habilitaciones", () => {
    expect(() => resolveOrigin({ K6_ENV: "produccion" })).toThrow(optInError);
  });

  it.each([undefined, "", "no es un origen"])("rechaza el origen de producción %j", (origin) => {
    expect(() => resolveOrigin({
      ...production,
      K6_PRODUCCION_ORIGIN: origin,
      K6_BASE_URL: production.K6_PRODUCCION_ORIGIN,
    })).toThrow(originError);
  });

  it("acepta el origen HTTPS de producción con ambas habilitaciones", () => {
    expect(resolveOrigin(production)).toBe("https://app.example.test");
  });

  it("rechaza HTTP en producción aunque ambas variables estén presentes", () => {
    expect(() => resolveOrigin({ ...production, K6_PRODUCCION_ORIGIN: "http://app.example.test" }))
      .toThrow(new Error("K6_PRODUCCION_ORIGIN requiere un origen HTTPS."));
  });

  it("rechaza rutas en la URL de producción", () => {
    expect(() => resolveOrigin({ ...production, K6_PRODUCCION_ORIGIN: "https://app.example.test/login" }))
      .toThrow(new Error("Indica solo el origen, sin credenciales, ruta, query ni fragmento."));
  });

  it("incluye el ambiente y el origen efectivo en el resumen de producción", () => {
    vi.stubGlobal("__ENV", { K6_BASE_URL: "https://app.example.test" });
    try {
      const report = renderSummary({
        date: "2026-10-30T01:02:03.000Z",
        env: "produccion",
        seed: "20260302",
        commit: "abcdef0",
        metrics: {},
      });
      expect(report).toContain("- Ambiente: `produccion`\n- Origen medido: `https://app.example.test`\n");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
