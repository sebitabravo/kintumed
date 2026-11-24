import { describe, expect, it } from "vitest";
import { etiquetaAccion, etiquetaRecurso, etiquetaResultado } from "./etiquetas";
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

  describe("etiquetaRecurso", () => {
    it("nombra la cuenta de usuario sin mostrar el identificador crudo", () => {
      const original =
        "cuenta:a6c3a529721a7186075aa0c1669cb77e774b3bc0f3d4ab759c082348a614856a";
      expect(etiquetaRecurso(original)).toEqual({ nombre: "Cuenta de usuario", detalle: original });
    });

    it("nombra la cama y deja la ruta con identificador como detalle", () => {
      const original = "/consola/cama/550e8400-e29b-41d4-a716-44665544000a";
      expect(etiquetaRecurso(original)).toEqual({ nombre: "Cama", detalle: original });
    });

    it("nombra la solicitud sin detalle cuando la ruta no lleva identificador", () => {
      const original = "/api/solicitudes";
      expect(etiquetaRecurso(original)).toEqual({ nombre: "Solicitud", detalle: null });
    });

    it("nombra la administración al consultar esta misma vista", () => {
      expect(etiquetaRecurso("/admin")).toEqual({ nombre: "Administración", detalle: null });
    });

    it("sin recurso responde con el texto de vacío", () => {
      expect(etiquetaRecurso(null)).toEqual({ nombre: "Sin recurso", detalle: null });
      expect(etiquetaRecurso("")).toEqual({ nombre: "Sin recurso", detalle: null });
    });

    it("nombra un recurso desconocido de cadena larga sin mostrarla", () => {
      const original = "sistema_externo:a6c3a529721a7186075aa0c1669cb77e774b3bc0f3d";
      expect(etiquetaRecurso(original)).toEqual({ nombre: "Recurso registrado", detalle: original });
    });

    it("muestra tal cual un recurso desconocido corto sin cadena ininterrumpida", () => {
      expect(etiquetaRecurso("catalogo_camas")).toEqual({ nombre: "Catalogo camas", detalle: null });
    });
  });
});
