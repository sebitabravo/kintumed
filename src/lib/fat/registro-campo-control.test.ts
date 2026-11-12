import { describe, expect, it } from "vitest";
import { enControl, enRuta } from "./registro-campo.ts";

describe("enControl (KIN-025, CU-23, D-106)", () => {
  it.each(["despachada", "en_curso", "entregada"])("permite completar el control con la atención %s", (estado) => {
    expect(enControl(estado)).toBe(true);
  });

  it.each(["cerrada", "otro"])("no permite controles con la atención %s", (estado) => {
    expect(enControl(estado)).toBe(false);
  });

  it("deja los incidentes solo en ruta", () => {
    expect(enRuta("entregada")).toBe(false);
  });
});
