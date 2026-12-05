import { describe, expect, it } from "vitest";
import { etiquetaAccion, etiquetaRecurso, etiquetaResultado, grupoResultado } from "./etiquetas";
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

  it("nombra los resultados que escriben las RPC de administración igual que el filtro", () => {
    expect(etiquetaResultado("ok")).toBe("Correcto");
    expect(etiquetaResultado("rechazado")).toBe("Rechazado");
  });

  it("agrupa cada resultado con su tono: éxito en finalizado y rechazo en alerta", () => {
    for (const resultado of ["exito", "correcto", "ok"]) {
      expect(grupoResultado(resultado)).toBe("finalizado");
    }
    for (const resultado of ["rechazo", "rechazado"]) {
      expect(grupoResultado(resultado)).toBe("alerta");
    }
  });

  it("deja neutro un resultado sin catalogar", () => {
    expect(grupoResultado("pendiente")).toBe("neutro");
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

describe("etiquetaAccion con acciones de triggers y RPC", () => {
  it.each([
    ["catalogo_insert", "Alta en catálogo"],
    ["catalogo_update", "Cambio en catálogo"],
    ["catalogo_delete", "Baja en catálogo"],
    ["evento_update", "Intento de modificar un evento"],
    ["evento_delete", "Intento de borrar un evento"],
    ["exportacion_insert", "Exportación estadística"],
    ["usuario_crear", "Creación de cuenta"],
    ["usuario_activo", "Cambio de estado de cuenta"],
    ["usuario_rol", "Cambio de rol"],
    ["cierre_mes", "Cierre mensual de indicadores"],
  ])("%s se muestra como «%s», sin identificador interno", (accion, etiqueta) => {
    expect(etiquetaAccion(accion)).toBe(etiqueta);
  });
});
