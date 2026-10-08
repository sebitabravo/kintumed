import { describe, expect, it } from "vitest";
import { AVISO_NO_CLINICO } from "./aviso";

describe("AVISO_NO_CLINICO", () => {
  it("matches the exact text required by RF-21", () => {
    expect(AVISO_NO_CLINICO).toBe(
      "Prototipo académico — sin datos reales, no reemplaza sistemas del hospital, no toma decisiones clínicas",
    );
  });

  it("is not empty", () => {
    expect(AVISO_NO_CLINICO.trim().length).toBeGreaterThan(0);
  });
});
