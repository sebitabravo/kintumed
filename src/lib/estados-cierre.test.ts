import { describe, expect, it } from "vitest";
import { MILESTONE_TYPES } from "@/db/enums";
import { transicionar } from "./estados";

describe("transicionar cerrar (KIN-025, Fig. 17, D-106)", () => {
  const completo = { hitos: [...MILESTONE_TYPES], entrega: true, controles: 1 };

  it("cierra con los 9 hitos, la entrega y un control", () => {
    expect(transicionar("entregada", "cerrar", { cierre: completo })).toEqual({
      ok: true,
      estadoNuevo: "cerrada",
    });
  });

  it.each([
    ["falta un hito", { ...completo, hitos: completo.hitos.slice(0, 8) }],
    ["falta la entrega", { ...completo, entrega: false }],
    ["no hay controles", { ...completo, controles: 0 }],
  ])("rechaza el cierre si %s", (_caso, cierre) => {
    expect(transicionar("entregada", "cerrar", { cierre })).toEqual({
      ok: false,
      razon: "guard_failed",
    });
  });

  it("no deja que completa:true anule un cierre incompleto", () => {
    const incompleto = { hitos: [], entrega: false, controles: 0 };
    expect(transicionar("entregada", "cerrar", { completa: true, cierre: incompleto })).toEqual({
      ok: false,
      razon: "guard_failed",
    });
  });

  it("conserva completa:true cuando no hay datos de cierre", () => {
    expect(transicionar("entregada", "cerrar", { completa: true })).toEqual({
      ok: true,
      estadoNuevo: "cerrada",
    });
  });
});
