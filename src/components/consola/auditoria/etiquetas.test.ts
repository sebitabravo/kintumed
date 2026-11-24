import { describe, expect, it } from "vitest";
import { etiquetaAccion, etiquetaResultado } from "./etiquetas";

// La vista de auditoría nunca muestra identificadores internos como texto (skill kintumed-design).
describe("etiquetas de la vista de auditoría", () => {
  it("nombra las acciones auditadas del sistema", () => {
    expect(etiquetaAccion("login")).toBe("Inicio de sesión");
    expect(etiquetaAccion("login_bloqueado")).toBe("Inicio de sesión bloqueado");
    expect(etiquetaAccion("acceso_denegado")).toBe("Acceso denegado");
    expect(etiquetaAccion("lectura")).toBe("Lectura");
  });

  it("humaniza una acción futura no catalogada en lugar de mostrar el identificador", () => {
    expect(etiquetaAccion("catalogo_cambiado")).toBe("Catalogo cambiado");
  });

  it("nombra los resultados conocidos", () => {
    expect(etiquetaResultado("exito")).toBe("Correcto");
    expect(etiquetaResultado("correcto")).toBe("Correcto");
    expect(etiquetaResultado("rechazo")).toBe("Rechazado");
  });
});
