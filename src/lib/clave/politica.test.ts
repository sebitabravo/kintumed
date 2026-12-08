import { describe, expect, it } from "vitest";
import { esquemaCambioClave, LARGO_MAXIMO_CLAVE, LARGO_MINIMO_CLAVE } from "./politica";

const base = { claveActual: "clave-actual-vieja", claveNueva: "nueva-clave-segura-2026", confirmacion: "nueva-clave-segura-2026" };
const motivo = (entrada: unknown): string => {
  const r = esquemaCambioClave.safeParse(entrada);
  return r.success ? "ok" : (r.error.issues[0]?.message ?? "");
};

describe("esquemaCambioClave", () => {
  it("acepta una entrada válida", () => {
    expect(esquemaCambioClave.safeParse(base).success).toBe(true);
  });

  it("fija el mínimo en 12 caracteres (supabase/config.toml)", () => {
    expect(LARGO_MINIMO_CLAVE).toBe(12);
    expect(motivo({ ...base, claveNueva: "once-chars!", confirmacion: "once-chars!" })).toBe("clave_corta");
  });

  it("acepta exactamente 12 caracteres y rechaza 11", () => {
    expect(motivo({ ...base, claveNueva: "doce-chars!!", confirmacion: "doce-chars!!" })).toBe("ok");
    expect(motivo({ ...base, claveNueva: "once-chars!", confirmacion: "once-chars!" })).toBe("clave_corta");
  });

  it("rechaza más de 72 bytes (límite de bcrypt en GoTrue), incluso con caracteres multibyte", () => {
    expect(LARGO_MAXIMO_CLAVE).toBe(72);
    const larga = "a".repeat(LARGO_MAXIMO_CLAVE + 1);
    expect(motivo({ ...base, claveNueva: larga, confirmacion: larga })).toBe("clave_larga");
    // 37 caracteres 'á' = 74 bytes UTF-8 (> 72 aunque tenga menos de 72 caracteres).
    const multibyte = "á".repeat(37);
    expect(motivo({ ...base, claveNueva: multibyte, confirmacion: multibyte })).toBe("clave_larga");
  });

  it("exige que la confirmación coincida", () => {
    expect(motivo({ ...base, confirmacion: "otra-clave-segura-2026" })).toBe("confirmacion_distinta");
  });

  it("rechaza una clave nueva igual a la actual", () => {
    const igual = "misma-clave-segura-2026";
    expect(motivo({ claveActual: igual, claveNueva: igual, confirmacion: igual })).toBe("misma_clave");
  });

  it("rechaza campos ajenos al contrato", () => {
    expect(esquemaCambioClave.safeParse({ ...base, rol: "admin" }).success).toBe(false);
  });

  it("exige la clave actual", () => {
    expect(motivo({ ...base, claveActual: "" })).toBe("datos_invalidos");
  });

  it("no ecoa los valores en el error", () => {
    const claveSintetica = "CLAVE-SINTETICA-DE-PRUEBA-0001";
    const r = esquemaCambioClave.safeParse({
      ...base,
      claveNueva: claveSintetica,
      confirmacion: "Otra-CLAVE-SINTETICA-0002",
    });
    expect(JSON.stringify(r)).not.toContain(claveSintetica);
  });
});
