import { describe, expect, it } from "vitest";
import { REQUEST_STATES } from "@/db/enums";
import { estadosDePropietario, propietarioActual, type FiltroPropietario } from "./bandeja";

const PROPIETARIOS: FiltroPropietario[] = ["operadora", "gestor_cama", "tripulacion"];

describe("filtro de propietario de la bandeja (KIN-025, RF-04, RF-15)", () => {
  it("cada estado aparece en el filtro de su propietario y en ningún otro", () => {
    for (const estado of REQUEST_STATES) {
      const dueño = propietarioActual(estado);
      for (const propietario of PROPIETARIOS) {
        const incluido = estadosDePropietario(propietario)?.includes(estado) ?? false;
        expect(incluido, `${estado} en ${propietario}`).toBe(propietario === dueño);
      }
    }
  });

  it("muestra la solicitud entregada en el filtro de la tripulación, que la cierra (CU-21)", () => {
    expect(estadosDePropietario("tripulacion")).toContain("entregada");
    expect(estadosDePropietario("operadora")).not.toContain("entregada");
  });

  it("los estados terminales no pertenecen a ningún propietario", () => {
    for (const propietario of PROPIETARIOS) {
      expect(estadosDePropietario(propietario)).not.toContain("cerrada");
      expect(estadosDePropietario(propietario)).not.toContain("rechazada");
    }
  });
});
