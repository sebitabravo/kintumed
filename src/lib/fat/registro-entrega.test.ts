import { describe, expect, it } from "vitest";
import { construirEntrega } from "./registro-campo";

const VALORES = {
  recintoId: "9001",
  receptorNombre: "Ana Sintética",
  receptorCargo: "Enfermera sintética",
  conforme: true,
};

describe("construirEntrega (KIN-020, CU-20)", () => {
  it("entrega datos del receptor con recinto numérico y conformidad", () => {
    expect(construirEntrega(VALORES)).toEqual({
      ok: true,
      datos: {
        recintoId: 9001,
        receptorNombre: "Ana Sintética",
        receptorCargo: "Enfermera sintética",
        conforme: true,
      },
    });
  });

  it("exige seleccionar el recinto", () => {
    expect(construirEntrega({ ...VALORES, recintoId: "" })).toEqual({
      ok: false,
      errores: { recintoId: "Seleccione el recinto de entrega." },
    });
  });

  it("exige el nombre del receptor con su mensaje de causa", () => {
    const resultado = construirEntrega({ ...VALORES, receptorNombre: "   " });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.errores.receptorNombre).toBe("Ingrese nombre del receptor.");
  });

  it("rechaza un RUT en el nombre con el mensaje de PII", () => {
    const resultado = construirEntrega({ ...VALORES, receptorNombre: "12.345.678-5" });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.errores.receptorNombre).toBe("El nombre no debe incluir RUN.");
  });

  it("rechaza un nombre de persona en el cargo", () => {
    const resultado = construirEntrega({ ...VALORES, receptorCargo: "Juan Perez" });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.errores.receptorCargo).toBe("El cargo no debe incluir nombres de personas ni RUN.");
    }
  });

  it("mantiene conforme=false como dato válido, sin convertirlo en éxito", () => {
    // CU-20 3a: «no conforme» lleva observación obligatoria.
    expect(
      construirEntrega({ ...VALORES, conforme: false, observacion: "Receptor no firma conformidad" }),
    ).toMatchObject({
      ok: true,
      datos: { conforme: false, observacion: "Receptor no firma conformidad" },
    });
  });
});
