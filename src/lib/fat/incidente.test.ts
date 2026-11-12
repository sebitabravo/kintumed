import { describe, expect, it } from "vitest";
import { esquemaIncidenteSync } from "./incidente";

describe("esquemaIncidenteSync (KIN-019, CU-19)", () => {
  it("acepta tipo de incidente del catálogo e impideContinuar booleano", () => {
    expect(esquemaIncidenteSync.safeParse({ tipoIncidenteId: 3, impideContinuar: true }).success).toBe(
      true,
    );
  });

  it("exige impideContinuar", () => {
    expect(esquemaIncidenteSync.safeParse({ tipoIncidenteId: 3 }).success).toBe(false);
  });

  it("rechaza texto libre en descripcion: el sync no lo acepta (contrato KIN-018)", () => {
    const resultado = esquemaIncidenteSync.safeParse({
      tipoIncidenteId: 3,
      impideContinuar: false,
      descripcion: "texto libre",
    });
    expect(resultado.success).toBe(false);
  });

  it("rechaza tipoIncidenteId no entero o fuera de smallint positivo", () => {
    expect(esquemaIncidenteSync.safeParse({ tipoIncidenteId: 0, impideContinuar: false }).success).toBe(
      false,
    );
    expect(esquemaIncidenteSync.safeParse({ tipoIncidenteId: 2.5, impideContinuar: false }).success).toBe(
      false,
    );
  });
});
