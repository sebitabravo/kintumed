import { describe, expect, it } from "vitest";
import { construirControlSignos, construirIncidente, leerNumeroCampo } from "./registro-campo";

describe("leerNumeroCampo (KIN-019)", () => {
  it("devuelve undefined para un campo vacío o solo con espacios", () => {
    expect(leerNumeroCampo("")).toBeUndefined();
    expect(leerNumeroCampo("   ")).toBeUndefined();
  });

  it("acepta coma decimal chilena en la temperatura", () => {
    expect(leerNumeroCampo("36,5")).toBe(36.5);
  });

  it("devuelve NaN para texto no numérico, para que el esquema lo rechace", () => {
    expect(Number.isNaN(leerNumeroCampo("abc"))).toBe(true);
  });
});

describe("construirControlSignos (KIN-019, CP-07)", () => {
  it("entrega solo los campos con valor", () => {
    const resultado = construirControlSignos({ fc: "80", glasgow: "14", sat: "" });
    expect(resultado).toEqual({ ok: true, datos: { fc: 80, glasgow: 14 } });
  });

  it("rechaza Glasgow 18 con el rango en el mensaje del campo", () => {
    const resultado = construirControlSignos({ glasgow: "18" });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.errores.glasgow).toBe("El puntaje Glasgow debe estar entre 3 y 15.");
    }
  });

  it("rechaza SAT 120 con el rango en el mensaje del campo", () => {
    const resultado = construirControlSignos({ sat: "120" });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.errores.sat).toBe("La saturación SAT debe estar entre 50 y 100 %.");
    }
  });

  it("acepta temperatura con coma decimal y rechaza texto", () => {
    expect(construirControlSignos({ temperatura: "36,5" })).toEqual({
      ok: true,
      datos: { temperatura: 36.5 },
    });
    const invalida = construirControlSignos({ temperatura: "abc" });
    expect(invalida.ok).toBe(false);
    if (!invalida.ok) expect(invalida.errores.temperatura).toBe("La temperatura debe ser un número.");
  });

  it("pide al menos un signo vital en lugar de registrar un control vacío", () => {
    const resultado = construirControlSignos({ fc: "", sat: "" });
    expect(resultado).toEqual({
      ok: false,
      errores: { general: "Ingrese al menos un signo vital." },
    });
  });
});

describe("construirIncidente (KIN-019, CU-19)", () => {
  it("exige seleccionar el tipo de incidente", () => {
    const resultado = construirIncidente({ tipoIncidenteId: "", impideContinuar: false, descripcion: "" });
    expect(resultado).toEqual({
      ok: false,
      errores: { tipoIncidenteId: "Seleccione el tipo de incidente." },
    });
  });

  it("entrega tipo de catálogo, impideContinuar y descripción sintética (RF-37)", () => {
    expect(
      construirIncidente({ tipoIncidenteId: "3", impideContinuar: true, descripcion: " Vía cortada sintética " }),
    ).toEqual({
      ok: true,
      datos: { tipoIncidenteId: 3, impideContinuar: true, descripcion: "Vía cortada sintética" },
    });
  });

  it("recorta la descripción antes de validar el límite de 200 caracteres", () => {
    const descripcion = "a".repeat(200);
    const campos = { tipoIncidenteId: "3", impideContinuar: false };

    expect(construirIncidente({ ...campos, descripcion: `${descripcion}   ` })).toEqual({
      ok: true,
      datos: { tipoIncidenteId: 3, impideContinuar: false, descripcion },
    });
    expect(construirIncidente({ ...campos, descripcion: `${descripcion}a   ` })).toEqual({
      ok: false,
      errores: { descripcion: "La descripción no puede superar 200 caracteres." },
    });
  });

  it("exige la descripción y rechaza un RUN en ella", () => {
    expect(construirIncidente({ tipoIncidenteId: "3", impideContinuar: false, descripcion: "  " })).toEqual({
      ok: false,
      errores: { descripcion: "Describa el incidente." },
    });
    const conRun = construirIncidente({
      tipoIncidenteId: "3",
      impideContinuar: false,
      descripcion: "Paciente 12.345.678-5 con fiebre",
    });
    expect(conRun.ok).toBe(false);
  });
});
