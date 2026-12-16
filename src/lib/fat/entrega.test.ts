import { describe, expect, it } from "vitest";
import { esquemaEntregaSync } from "./entrega";

const ENTREGA_VALIDA = {
  recintoId: 3,
  receptorNombre: "Ana Sintética",
  receptorCargo: "Enfermera sintética",
  conforme: true,
};

describe("esquemaEntregaSync (KIN-020, CU-20, D-14)", () => {
  it("acepta receptor sintético con cargo, conformidad y recinto", () => {
    expect(esquemaEntregaSync.safeParse(ENTREGA_VALIDA).success).toBe(true);
  });

  it("rechaza un RUT en el nombre del receptor", () => {
    const resultado = esquemaEntregaSync.safeParse({
      ...ENTREGA_VALIDA,
      receptorNombre: "Ana 12.345.678-5",
    });
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.path).toEqual(["receptorNombre"]);
  });

  it("rechaza un nombre de persona real en el cargo", () => {
    const resultado = esquemaEntregaSync.safeParse({
      ...ENTREGA_VALIDA,
      receptorCargo: "Juan Perez",
    });
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.path).toEqual(["receptorCargo"]);
  });

  it("rechaza nombre vacío y nombre de más de 80 caracteres", () => {
    expect(esquemaEntregaSync.safeParse({ ...ENTREGA_VALIDA, receptorNombre: "   " }).success).toBe(false);
    expect(
      esquemaEntregaSync.safeParse({ ...ENTREGA_VALIDA, receptorNombre: "a".repeat(81) }).success,
    ).toBe(false);
  });

  it("exige conformidad booleana y recinto entero positivo", () => {
    expect(esquemaEntregaSync.safeParse({ ...ENTREGA_VALIDA, conforme: undefined }).success).toBe(false);
    expect(esquemaEntregaSync.safeParse({ ...ENTREGA_VALIDA, recintoId: 0 }).success).toBe(false);
  });

  it("rechaza claves desconocidas", () => {
    expect(esquemaEntregaSync.safeParse({ ...ENTREGA_VALIDA, notas: "x" }).success).toBe(false);
  });

  it("normaliza observación vacía o en blanco a undefined cuando hay conformidad", () => {
    const resultado = esquemaEntregaSync.safeParse({ ...ENTREGA_VALIDA, observacion: "   " });
    expect(resultado.success).toBe(true);
    if (resultado.success) expect(resultado.data.observacion).toBeUndefined();
  });
});
