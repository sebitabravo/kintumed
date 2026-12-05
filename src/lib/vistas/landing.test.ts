import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import { rutaVistaInicial, vistaInicial } from "./landing";

describe("rutaVistaInicial", () => {
  it("resuelve la vista de inicio del auditor a la consola, como la página de entrada", () => {
    expect(rutaVistaInicial("auditor")).toBe("/consola");
  });

  it("entrega la ruta concreta de cada rol que redirige", () => {
    expect(rutaVistaInicial("operadora")).toBe("/consola/solicitudes");
    expect(rutaVistaInicial("tripulacion")).toBe("/pwa/atenciones");
  });
});

describe("vistaInicial", () => {
  it("define una vista para cada rol", () => {
    for (const rol of USER_ROLES) {
      expect(["ruta", "inicio"], rol).toContain(vistaInicial(rol).tipo);
    }
  });

  it("lleva a operadora a la bandeja de solicitudes", () => {
    expect(vistaInicial("operadora")).toEqual({ tipo: "ruta", ruta: "/consola/solicitudes" });
  });

  it("lleva a gestor de cama a su gestión de cama y a admin a su panel", () => {
    expect(vistaInicial("gestor_cama")).toEqual({ tipo: "ruta", ruta: "/consola/cama" });
    expect(vistaInicial("admin")).toEqual({ tipo: "ruta", ruta: "/admin" });
  });

  it("dirige a jefatura a la vista de indicadores", () => {
    expect(vistaInicial("jefatura")).toEqual({ tipo: "ruta", ruta: "/consola/indicadores" });
  });

  it("mantiene el inicio del auditor y dirige la tripulación a sus atenciones", () => {
    expect(vistaInicial("auditor")).toEqual({ tipo: "inicio" });
    expect(vistaInicial("tripulacion")).toEqual({ tipo: "ruta", ruta: "/pwa/atenciones" });
  });
});
