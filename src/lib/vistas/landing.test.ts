import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import { vistaInicial, type VistaInicial } from "./landing";

const issuesDe = (vista: VistaInicial): readonly string[] => (vista.tipo === "pendiente" ? vista.issues : []);

describe("vistaInicial", () => {
  it("define una vista para cada rol", () => {
    for (const rol of USER_ROLES) {
      expect(["ruta", "pendiente"], rol).toContain(vistaInicial(rol).tipo);
    }
  });

  it("lleva a operadora a la bandeja de solicitudes", () => {
    expect(vistaInicial("operadora")).toEqual({ tipo: "ruta", ruta: "/consola/solicitudes" });
  });

  it("lleva a gestor de cama a su gestión de cama y a admin a su panel", () => {
    expect(vistaInicial("gestor_cama")).toEqual({ tipo: "ruta", ruta: "/consola/cama" });
    expect(vistaInicial("admin")).toEqual({ tipo: "ruta", ruta: "/admin" });
  });

  it("ya no anuncia la bandeja como pendiente para jefatura", () => {
    expect(issuesDe(vistaInicial("jefatura"))).not.toContain("KIN-011 · #17 bandeja");
    expect(issuesDe(vistaInicial("jefatura"))).toContain("KIN-012 · #18 historial");
    expect(issuesDe(vistaInicial("jefatura"))).toContain("KIN-026 · #32 indicadores");
  });

  it("nombra la auditoría pendiente y dirige la tripulación a sus atenciones", () => {
    expect(issuesDe(vistaInicial("auditor"))).toContain("KIN-029 · #35 auditoría");
    expect(vistaInicial("tripulacion")).toEqual({ tipo: "ruta", ruta: "/pwa/atenciones" });
  });
});
