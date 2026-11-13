import { describe, expect, it } from "vitest";
import { esquemaEntregaSync } from "./entrega";
import { construirEntrega } from "./registro-campo";

const BASE = { recintoId: 3, receptorNombre: "Ana Sintética", receptorCargo: "Enfermera sintética" };

// CU-20 3a (Informe 2): «El receptor no firma conformidad: se registra “no conforme” con observación obligatoria».
describe("observación de la entrega (CU-20 3a)", () => {
  it("acepta la entrega conforme sin observación y con ella", () => {
    expect(esquemaEntregaSync.safeParse({ ...BASE, conforme: true }).success).toBe(true);
    expect(esquemaEntregaSync.safeParse({ ...BASE, conforme: true, observacion: "Sin novedades" }).success).toBe(true);
  });

  it("exige la observación cuando no hay conformidad", () => {
    const sin = esquemaEntregaSync.safeParse({ ...BASE, conforme: false });
    expect(sin.success).toBe(false);
    expect(sin.error?.issues[0]?.path).toEqual(["observacion"]);
    expect(esquemaEntregaSync.safeParse({ ...BASE, conforme: false, observacion: "   " }).success).toBe(false);
    expect(
      esquemaEntregaSync.safeParse({ ...BASE, conforme: false, observacion: "Receptor no firma" }).success,
    ).toBe(true);
  });

  it("rechaza un RUN o un nombre de persona y más de 200 caracteres", () => {
    for (const observacion of ["Habló con 12.345.678-5", "Lo recibió Juan Perez", "a".repeat(201)]) {
      expect(esquemaEntregaSync.safeParse({ ...BASE, conforme: false, observacion }).success, observacion).toBe(false);
    }
  });

  it("el formulario descarta una observación vacía y la pide si no hay conformidad", () => {
    expect(construirEntrega({ ...BASE, recintoId: "3", conforme: true, observacion: "  " })).toEqual({
      ok: true,
      datos: { ...BASE, conforme: true },
    });
    const sinConformidad = construirEntrega({ ...BASE, recintoId: "3", conforme: false, observacion: "" });
    expect(sinConformidad).toEqual({
      ok: false,
      errores: { observacion: "Indique por qué el receptor no conforma la entrega." },
    });
  });
});
