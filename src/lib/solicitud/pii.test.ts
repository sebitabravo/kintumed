import { describe, expect, it } from "vitest";
import { detectarPii } from "./pii";
import { CASOS_PII } from "../../../tests/support/pii-casos";

describe("detectarPii", () => {
  it("detecta un RUN con puntos y guion", () => {
    const hallazgos = detectarPii({ observaciones: "Referencia de hoja 00.000.000-0 del cuaderno." });

    expect(hallazgos).toEqual([{ campo: "observaciones", tipo: "run", fragmento: "00.000.000-0" }]);
  });

  it("detecta un RUN sin puntos y con dígito verificador K", () => {
    expect(detectarPii({ observaciones: "Folio interno 0000000-K anotado al margen" })).toEqual([
      { campo: "observaciones", tipo: "run", fragmento: "0000000-K" },
    ]);
  });

  it("detecta un nombre marcado por contexto", () => {
    expect(detectarPii({ observaciones: "Llamó la paciente María Soto y confirma el traslado" })).toEqual([
      { campo: "observaciones", tipo: "nombre", fragmento: "María Soto" },
    ]);
  });

  it("detecta marcadores con mayúscula inicial", () => {
    expect(detectarPii({ motivo: "Paciente Sintético sin antecedentes" })).toEqual([
      { campo: "motivo", tipo: "nombre", fragmento: "Sintético" },
    ]);
  });

  it("detecta marcadores con punto y mayúscula inicial", () => {
    expect(detectarPii({ motivo: "Sra. María" })).toEqual([
      { campo: "motivo", tipo: "nombre", fragmento: "María" },
    ]);
  });

  it("no marca una palabra común en minúscula después del marcador", () => {
    expect(detectarPii({ motivo: "Paciente estable, sin cambios" })).toEqual([]);
  });

  it("no marca estado clínico ni logística con mayúscula inicial después del marcador", () => {
    expect(detectarPii({ motivo: "Paciente Estable" })).toEqual([]);
    expect(detectarPii({ motivo: "Paciente Traslado urgente" })).toEqual([]);
    expect(detectarPii({ motivo: "Paciente Crítico, sin cambios" })).toEqual([]);
  });

  it("no marca logística limpia ni códigos sintéticos", () => {
    expect(
      detectarPii({
        observaciones: "Sala 12, cama 3. Coordinar con anexo 4123. Paciente PAC-0001 estable.",
        salaCamaOrigen: "UPC-2",
      }),
    ).toEqual([]);
  });

  it("informa el campo y conserva ambos tipos cuando hay varios hallazgos", () => {
    const hallazgos = detectarPii({
      observaciones: "nombre: Juan Pérez",
      salaCamaOrigen: "cama 2, RUN 00.000.000-0",
    });

    expect(hallazgos).toEqual([
      { campo: "observaciones", tipo: "nombre", fragmento: "Juan Pérez" },
      { campo: "salaCamaOrigen", tipo: "run", fragmento: "00.000.000-0" },
    ]);
  });

  it("ignora campos vacíos o ausentes", () => {
    expect(detectarPii({ observaciones: null, salaCamaOrigen: undefined, otro: "" })).toEqual([]);
  });

  it.each(["Jefe Turno", "Médico Residente", "Enfermera Jefa", "Coordinadora Camas", "Médico Residénte"])(
    "no marca el cargo %s con la detección optativa de nombres",
    (receptorCargo) => {
      expect(
        detectarPii({ receptorCargo }, { nombresSinMarcadorEn: ["receptorCargo"] }),
      ).toEqual([]);
    },
  );

  it("marca candidatos que no son cargos completos del vocabulario", () => {
    expect(
      detectarPii({ receptorCargo: "Jefe Ramírez" }, { nombresSinMarcadorEn: ["receptorCargo"] }),
    ).toEqual([{ campo: "receptorCargo", tipo: "nombre", fragmento: "Jefe Ramírez" }]);
  });

  it("conserva la detección optativa de nombres sin marcador", () => {
    expect(
      detectarPii({ receptorCargo: "Juan Pérez" }, { nombresSinMarcadorEn: ["receptorCargo"] }),
    ).toEqual([{ campo: "receptorCargo", tipo: "nombre", fragmento: "Juan Pérez" }]);
  });

  it("no activa la detección de nombres sin marcador por defecto", () => {
    expect(detectarPii({ receptorCargo: "Juan Pérez" })).toEqual([]);
  });
});

describe("detectarPii con evasiones (tabla compartida con el espejo SQL)", () => {
  it.each(CASOS_PII)("$nombre", ({ texto, sinMarcador, bloquea }) => {
    const opciones = sinMarcador ? { nombresSinMarcadorEn: ["texto"] } : {};

    expect(detectarPii({ texto }, opciones).length > 0).toBe(bloquea);
  });

  it("informa una sola vez el nombre que sigue a un marcador", () => {
    expect(detectarPii({ observaciones: "Paciente Juan Pérez" }, { nombresSinMarcadorEn: ["observaciones"] }))
      .toEqual([{ campo: "observaciones", tipo: "nombre", fragmento: "Juan Pérez" }]);
  });

  it("devuelve el RUN con guion ASCII aunque el texto traiga un guion Unicode", () => {
    expect(detectarPii({ observaciones: "Folio 00.000.000\u{2013}0" })).toEqual([
      { campo: "observaciones", tipo: "run", fragmento: "00.000.000-0" },
    ]);
  });
});
