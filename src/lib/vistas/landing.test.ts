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

  it("lleva a operadora a la captura de solicitud mientras no exista la bandeja", () => {
    expect(vistaInicial("operadora")).toEqual({ tipo: "ruta", ruta: "/consola/solicitudes/nueva" });
  });

  it("lleva a gestor de cama a su gestión de cama y a admin a su panel", () => {
    expect(vistaInicial("gestor_cama")).toEqual({ tipo: "ruta", ruta: "/consola/cama" });
    expect(vistaInicial("admin")).toEqual({ tipo: "ruta", ruta: "/admin" });
  });

  it("nombra las issues que traen la vista de jefatura, auditor y tripulación", () => {
    expect(issuesDe(vistaInicial("jefatura"))).toContain("KIN-011 · #17 bandeja");
    expect(issuesDe(vistaInicial("auditor"))).toContain("KIN-029 · #35 auditoría");
    expect(issuesDe(vistaInicial("tripulacion"))).toContain("KIN-016 · #22 PWA instalable");
  });
});
