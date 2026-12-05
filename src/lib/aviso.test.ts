import { describe, expect, it } from "vitest";
import { AVISO_NO_CLINICO } from "./aviso";

describe("aviso no clínico (RF-21, D-122)", () => {
  it("declara datos sintéticos y que no reemplaza sistemas ni decisiones clínicas", () => {
    expect(AVISO_NO_CLINICO).toMatch(/datos sintéticos/);
    expect(AVISO_NO_CLINICO).toMatch(/no reemplaza los sistemas del hospital/);
    expect(AVISO_NO_CLINICO).toMatch(/decisiones clínicas/);
  });
});
