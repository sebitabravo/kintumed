import { describe, expect, it } from "vitest";
import { catalogosSinteticos } from "./catalogos";

describe("catalogosSinteticos", () => {
  const catalogos = catalogosSinteticos();

  it("carga las claves vigentes de D-31 y D-120 con su tipo y regla de cama", () => {
    expect(catalogos.claveTraslado.filter((clave) => clave.vigente)
      .map(({ id, descripcion, tipo, requiereCama, vigente }) => ({
        id, descripcion, tipo, requiereCama, vigente,
      }))).toEqual([
      { id: 4, descripcion: "Traslado a otro centro hospitalario", tipo: "destino", requiereCama: true, vigente: true },
      { id: 6, descripcion: "Traslado a domicilio", tipo: "destino", requiereCama: false, vigente: true },
      {
        id: 11,
        descripcion: "Clave observada en la digitación de la unidad; significado pendiente (KIN-042)",
        tipo: "destino",
        requiereCama: false,
        vigente: true,
      },
      { id: 15, descripcion: "Otros trámites", tipo: "destino", requiereCama: false, vigente: true },
      {
        id: 16,
        descripcion: "Traslado no realizado o suspendido",
        tipo: "resultado",
        requiereCama: false,
        vigente: true,
      },
    ]);
  });

  it("uses the base vehicle, recinto, intake, suspension, and requirement catalogs", () => {
    expect(catalogos.tipoMovil.map(({ codigo, nombre }) => ({ codigo, nombre }))).toEqual([
      { codigo: "ATS", nombre: "Transporte simple" },
      { codigo: "BAS", nombre: "Básico" },
      { codigo: "AVA", nombre: "Avanzado" },
      { codigo: "AEM", nombre: "Aeromédico" },
    ]);

    const bases = catalogos.base as Array<{ codigo: string; nombre: string; vigente?: boolean }>;
    expect(bases.map(({ codigo, nombre, vigente }) => ({ codigo, nombre, vigente }))).toEqual(
      ["3", "9", "13", "15", "18", "20", "ASA"].map((codigo) => ({
        codigo,
        nombre: codigo,
        vigente: false,
      })),
    );

    expect(catalogos.recinto.map(({ codigo, nombre, tipo, comuna }) => ({ codigo, nombre, tipo, comuna })))
      .toEqual([
        { codigo: "HHHA", nombre: "Hospital Dr. Hernán Henríquez Aravena", tipo: "hospital_red", comuna: null },
        { codigo: "HCUM", nombre: "Hospital Clínico Universidad Mayor", tipo: "clinica", comuna: null },
        { codigo: "CAT", nombre: "Sin nombre en Informe 2 (sigla CAT)", tipo: "otro", comuna: null },
        { codigo: "CONAC", nombre: "Corporación Nacional del Cáncer", tipo: "otro", comuna: null },
        { codigo: "DIALISIS", nombre: "Centros de diálisis", tipo: "dialisis", comuna: null },
        { codigo: "DOMICILIO", nombre: "Domicilio", tipo: "domicilio", comuna: null },
      ]);

    expect(catalogos.viaIngreso.map(({ nombre }) => nombre)).toEqual(["correo", "teléfono", "presencial"]);
    expect(catalogos.motivoSuspension.map(({ nombre }) => nombre)).toEqual([
      "cupo", "clínico", "administrativo", "paciente", "móvil",
    ]);
    expect(catalogos.requerimiento.map(({ nombre }) => nombre)).toEqual([
      "Camilla", "Sentado", "Inmovilización", "BIC", "Incubadora", "Oxígeno", "CVC", "TET", "Vía venosa",
      "SNY", "SNG", "Sonda Foley", "Contención", "Aislamiento", "No vidente", "Hipoacúsico", "Obeso",
      "Postrado",
    ]);
  });
});
