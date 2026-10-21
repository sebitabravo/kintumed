import { describe, expect, it } from "vitest";
import { convertirCampos, definicionCatalogo, esCatalogoAdministrable } from "./catalogos";

describe("esCatalogoAdministrable", () => {
  it("acepta solo los cinco catálogos del CU-14", () => {
    for (const catalogo of ["clave_traslado", "base", "recinto", "movil", "requerimiento"]) {
      expect(esCatalogoAdministrable(catalogo)).toBe(true);
    }
  });

  it("rechaza catálogos fuera del CU-14 y nombres de tabla arbitrarios", () => {
    expect(esCatalogoAdministrable("rol")).toBe(false);
    expect(esCatalogoAdministrable("motivo_rechazo")).toBe(false);
    expect(esCatalogoAdministrable("base; DROP TABLE usuario")).toBe(false);
  });
});

describe("convertirCampos", () => {
  it("convierte enteros y booleanos desde el texto del formulario", () => {
    const valores = convertirCampos("clave_traslado", {
      id: "11",
      descripcion: "Otros",
      tipo: "resultado",
      requiere_cama: "false",
    });

    expect(valores).toEqual({ id: 11, descripcion: "Otros", tipo: "resultado", requiere_cama: false });
  });

  it("omite el campo opcional vacío", () => {
    const valores = convertirCampos("recinto", {
      codigo: "HCUM",
      nombre: "Hospital de prueba",
      tipo: "clinica",
      comuna: "",
    });

    expect(valores).not.toHaveProperty("comuna");
  });
});

describe("esquemas de alta por catálogo", () => {
  it("rechaza un tipo de recinto fuera del Informe 2", () => {
    const esquema = definicionCatalogo("recinto").esquema;

    expect(esquema.safeParse({ codigo: "X", nombre: "Y", tipo: "farmacia" }).success).toBe(false);
  });

  it("rechaza un estado de móvil desconocido", () => {
    const esquema = definicionCatalogo("movil").esquema;

    expect(
      esquema.safeParse({ numero: "M-1", tipo_movil_id: 1, base_id: 1, estado: "perdido" }).success,
    ).toBe(false);
  });

  it("rechaza un tipo de clave fuera de destino y resultado", () => {
    const esquema = definicionCatalogo("clave_traslado").esquema;

    expect(esquema.safeParse({ id: 20, descripcion: "X", tipo: "otro", requiere_cama: false }).success).toBe(false);
  });

  it("no acepta vigente en el alta: el servicio siempre crea el elemento vigente", () => {
    const esquema = definicionCatalogo("base").esquema;

    expect(esquema.safeParse({ codigo: "B1", nombre: "Base 1", vigente: false }).success).toBe(false);
  });

  it("acepta un requerimiento completo", () => {
    const esquema = definicionCatalogo("requerimiento").esquema;

    expect(esquema.safeParse({ codigo: "CAM", nombre: "Camilla", categoria: "equipamiento" }).success).toBe(true);
  });
});
