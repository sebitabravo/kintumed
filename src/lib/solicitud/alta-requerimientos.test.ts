import { describe, expect, it } from "vitest";
import { esquemaAltaSolicitud } from "./alta";

const BASE = {
  claveId: 1,
  viaIngresoId: 1,
  servicioOrigenId: 1,
  destinoSolicitadoId: 1,
  tipoMovilReqId: 1,
  pacienteCodigo: "PAC-0001",
};

// SP 1.1 del Informe 2: el alta registra requerimientos y condiciones del paciente.
describe("requerimientos del alta (SP 1.1)", () => {
  it("son opcionales y por defecto quedan vacíos", () => {
    const resultado = esquemaAltaSolicitud.parse(BASE);
    expect(resultado.requerimientoIds).toEqual([]);
  });

  it("acepta una lista de ids del catálogo", () => {
    expect(esquemaAltaSolicitud.parse({ ...BASE, requerimientoIds: [1, 5, 18] }).requerimientoIds).toEqual([1, 5, 18]);
  });

  it.each([
    ["repetidos", [2, 2]],
    ["fuera de smallint", [32768]],
    ["no positivos", [0]],
    ["más de 18", Array.from({ length: 19 }, (_, indice) => indice + 1)],
  ])("rechaza ids %s", (_caso, requerimientoIds) => {
    expect(esquemaAltaSolicitud.safeParse({ ...BASE, requerimientoIds }).success).toBe(false);
  });
});
