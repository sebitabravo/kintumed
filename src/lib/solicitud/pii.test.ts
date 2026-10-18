import { describe, expect, it } from "vitest";
import { detectarPii } from "./pii";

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
});
