import { describe, expect, it } from "vitest";
import { MILESTONE_TYPES } from "../../db/enums.ts";
import {
  estadoCierreEnCola,
  etiquetaFaltante,
  faltantesCierre,
  faltantesTrasCola,
  puedeCerrarAtencion,
} from "./cierre.ts";

const HITOS_COMPLETOS = [...MILESTONE_TYPES];

describe("faltantesCierre (KIN-025, CU-21, CU-23, D-106)", () => {
  it("no devuelve faltantes con 9 hitos, entrega y un control", () => {
    expect(faltantesCierre({ hitos: HITOS_COMPLETOS, entrega: true, controles: 1 })).toEqual([]);
  });

  it("lista cada hito ausente con el prefijo hito_", () => {
    const hitos = HITOS_COMPLETOS.filter((codigo) => codigo !== "regreso" && codigo !== "disponible");
    expect(faltantesCierre({ hitos, entrega: true, controles: 1 })).toEqual([
      "hito_regreso",
      "hito_disponible",
    ]);
  });

  it("exige la entrega del paciente", () => {
    expect(faltantesCierre({ hitos: HITOS_COMPLETOS, entrega: false, controles: 1 })).toEqual(["entrega"]);
  });

  it("exige al menos un control de signos", () => {
    expect(faltantesCierre({ hitos: HITOS_COMPLETOS, entrega: true, controles: 0 })).toEqual([
      "control_signos",
    ]);
  });

  it("ordena hitos, entrega y controles, igual que la función SQL", () => {
    expect(faltantesCierre({ hitos: [], entrega: false, controles: 0 })).toEqual([
      ...MILESTONE_TYPES.map((codigo) => `hito_${codigo}`),
      "entrega",
      "control_signos",
    ]);
  });

  it("ignora códigos de hito repetidos o desconocidos", () => {
    const hitos = [...HITOS_COMPLETOS, "disponible", "inventado"];
    expect(faltantesCierre({ hitos, entrega: true, controles: 3 })).toEqual([]);
  });
});

describe("etiquetaFaltante", () => {
  it("traduce cada código de faltante a un texto de interfaz", () => {
    const codigos = faltantesCierre({ hitos: [], entrega: false, controles: 0 });
    for (const codigo of codigos) {
      expect(etiquetaFaltante(codigo)).not.toBe(codigo);
    }
  });

  it("devuelve el código tal cual si no lo conoce", () => {
    expect(etiquetaFaltante("otro")).toBe("otro");
  });
});

describe("puedeCerrarAtencion", () => {
  it("es verdadero solo sin faltantes", () => {
    expect(puedeCerrarAtencion({ hitos: HITOS_COMPLETOS, entrega: true, controles: 1 })).toBe(true);
    expect(puedeCerrarAtencion({ hitos: HITOS_COMPLETOS, entrega: false, controles: 1 })).toBe(false);
  });
});

const ATENCION = "00000000-0000-4000-8000-000000000001";
const OTRA = "00000000-0000-4000-8000-000000000002";

describe("faltantesTrasCola (KIN-025, CU-23)", () => {
  const faltantes = ["hito_regreso", "hito_disponible", "control_signos"];

  it("descuenta lo que ya está pendiente en la cola de esta atención", () => {
    const eventos = [
      { agregadoId: ATENCION, tipo: "hito_regreso", estado: "pendiente" as const },
      { agregadoId: ATENCION, tipo: "control_signos", estado: "pendiente" as const },
    ];
    expect(faltantesTrasCola(faltantes, eventos, ATENCION)).toEqual(["hito_disponible"]);
  });

  it("no descuenta eventos de otra atención ni eventos en revisión", () => {
    const eventos = [
      { agregadoId: OTRA, tipo: "hito_regreso", estado: "pendiente" as const },
      { agregadoId: ATENCION, tipo: "hito_disponible", estado: "en_revision" as const },
    ];
    expect(faltantesTrasCola(faltantes, eventos, ATENCION)).toEqual(faltantes);
  });
});

describe("estadoCierreEnCola", () => {
  it("distingue cierre pendiente, en revisión y ausente", () => {
    expect(estadoCierreEnCola([], ATENCION)).toBe("ninguno");
    expect(
      estadoCierreEnCola([{ agregadoId: ATENCION, tipo: "cerrar_atencion", estado: "pendiente" }], ATENCION),
    ).toBe("pendiente");
    expect(
      estadoCierreEnCola([{ agregadoId: ATENCION, tipo: "cerrar_atencion", estado: "en_revision" }], ATENCION),
    ).toBe("en_revision");
    expect(
      estadoCierreEnCola([{ agregadoId: OTRA, tipo: "cerrar_atencion", estado: "pendiente" }], ATENCION),
    ).toBe("ninguno");
  });

  it("prefiere pendiente cuando hay un reintento tras un cierre en revisión", () => {
    const eventos = [
      { agregadoId: ATENCION, tipo: "cerrar_atencion", estado: "en_revision" as const },
      { agregadoId: ATENCION, tipo: "cerrar_atencion", estado: "pendiente" as const },
    ];
    expect(estadoCierreEnCola(eventos, ATENCION)).toBe("pendiente");
  });
});
