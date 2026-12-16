import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import { enlacesDeNavegacion } from "./navegacion";

describe("enlacesDeNavegacion", () => {
  it("da a cada rol al menos una vista y siempre cerrar sesión", () => {
    for (const rol of USER_ROLES) {
      const enlaces = enlacesDeNavegacion(rol);
      expect(enlaces.length, rol).toBeGreaterThan(0);
      expect(enlaces.at(-1)).toEqual({ texto: "Cerrar sesión", href: "/logout" });
    }
  });

  it("ofrece Ayuda al final para todos los roles, antes de cerrar sesión", () => {
    for (const rol of USER_ROLES) {
      const enlaces = enlacesDeNavegacion(rol);
      expect(enlaces.at(-2), rol).toEqual({ texto: "Ayuda", href: "/manual" });
      expect(enlaces.at(-1), rol).toEqual({ texto: "Cerrar sesión", href: "/logout" });
    }
  });

  it("ofrece Mi cuenta antes de Ayuda a todos los roles (contraseña y verificación en dos pasos)", () => {
    for (const rol of USER_ROLES) {
      expect(enlacesDeNavegacion(rol).at(-3), rol).toEqual({ texto: "Mi cuenta", href: "/cuenta" });
    }
  });

  it("da a tripulación Inicio, Mi cuenta y Ayuda antes de cerrar sesión", () => {
    expect(enlacesDeNavegacion("tripulacion")).toEqual([
      { texto: "Inicio", href: "/pwa/atenciones" },
      { texto: "Mi cuenta", href: "/cuenta" },
      { texto: "Ayuda", href: "/manual" },
      { texto: "Cerrar sesión", href: "/logout" },
    ]);
  });

  it("muestra a admin el panel, la bandeja, la auditoría y las dos secciones de administración", () => {
    expect(enlacesDeNavegacion("admin").map((enlace) => enlace.href)).toEqual([
      "/admin",
      "/consola/solicitudes",
      "/consola/exportacion",
      "/admin/usuarios",
      "/admin/auditoria",
      "/admin/catalogos",
      "/cuenta",
      "/manual",
      "/logout",
    ]);
  });

  it("lleva a operadora a la bandeja y a gestor a la gestión de cama", () => {
    expect(enlacesDeNavegacion("operadora")[0]).toEqual({
      texto: "Bandeja",
      href: "/consola/solicitudes",
    });
    expect(enlacesDeNavegacion("operadora")[1]).toEqual({
      texto: "Nueva solicitud",
      href: "/consola/solicitudes/nueva",
    });
    expect(enlacesDeNavegacion("gestor_cama")[0]).toEqual({
      texto: "Gestión de cama",
      href: "/consola/cama",
    });
  });

  it("muestra indicadores, auditoría y exportación a jefatura; exportación a auditoría", () => {
    expect(enlacesDeNavegacion("jefatura").map((enlace) => enlace.href)).toEqual([
      "/consola/indicadores",
      "/consola/solicitudes",
      "/consola/exportacion",
      "/admin/auditoria",
      "/cuenta",
      "/manual",
      "/logout",
    ]);
    expect(enlacesDeNavegacion("auditor").map((enlace) => enlace.href)).toEqual([
      "/consola",
      "/consola/solicitudes",
      "/consola/exportacion",
      "/cuenta",
      "/manual",
      "/logout",
    ]);
  });

  it("abre la auditoría solo a Jefatura y Administrador", () => {
    expect(enlacesDeNavegacion("admin").map((enlace) => enlace.href)).toContain("/admin/auditoria");
    expect(enlacesDeNavegacion("jefatura").map((enlace) => enlace.href)).toContain("/admin/auditoria");
    for (const rol of ["operadora", "gestor_cama", "tripulacion", "auditor"] as const) {
      expect(enlacesDeNavegacion(rol).map((enlace) => enlace.href)).not.toContain("/admin/auditoria");
    }
  });
});