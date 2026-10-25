import { describe, expect, it } from "vitest";
import { esquemaDespacho, puedeDespachar, traducirErrorDespacho } from "./despacho.ts";

const SOLICITUD = "00000000-0000-4000-8000-000000000101";
const TANGO = "00000000-0000-4000-8000-000000000301";
const CHARLY = "00000000-0000-4000-8000-000000000302";

const entradaValida = {
  solicitudId: SOLICITUD,
  movilId: 30002,
  tripulacion: [
    { usuarioId: TANGO, funcion: "tango" },
    { usuarioId: CHARLY, funcion: "charly" },
  ],
};

describe("esquemaDespacho", () => {
  it("acepta una entrada con tango y charly", () => {
    expect(esquemaDespacho.safeParse(entradaValida).success).toBe(true);
  });

  it("rechaza una solicitud que no es UUID", () => {
    expect(esquemaDespacho.safeParse({ ...entradaValida, solicitudId: "x" }).success).toBe(false);
  });

  it("rechaza un móvil fuera de smallint positivo", () => {
    expect(esquemaDespacho.safeParse({ ...entradaValida, movilId: 0 }).success).toBe(false);
    expect(esquemaDespacho.safeParse({ ...entradaValida, movilId: 32768 }).success).toBe(false);
  });

  it("rechaza una función de tripulación fuera del catálogo", () => {
    const tripulacion = [{ usuarioId: TANGO, funcion: "medico" }];
    expect(esquemaDespacho.safeParse({ ...entradaValida, tripulacion }).success).toBe(false);
  });

  it("rechaza una tripulación vacía", () => {
    expect(esquemaDespacho.safeParse({ ...entradaValida, tripulacion: [] }).success).toBe(false);
  });

  it("rechaza campos fuera del contrato", () => {
    expect(esquemaDespacho.safeParse({ ...entradaValida, estado: "despachada" }).success).toBe(false);
  });
});

describe("puedeDespachar", () => {
  it("permite solo a la operadora asignar móviles", () => {
    expect(puedeDespachar("operadora")).toBe(true);
    for (const rol of ["gestor_cama", "tripulacion", "jefatura", "admin", "auditor"] as const) {
      expect(puedeDespachar(rol)).toBe(false);
    }
  });
});

describe("traducirErrorDespacho", () => {
  it.each([
    [{ code: "42501", message: "rol_no_autorizado" }, 403, "rol_no_autorizado"],
    [{ code: "P0002", message: "solicitud_no_encontrada" }, 404, "solicitud_no_encontrada"],
    [{ code: "P0002", message: "movil_no_encontrado" }, 404, "movil_no_encontrado"],
    [{ code: "P0001", message: "estado_invalido" }, 409, "estado_invalido"],
    [{ code: "P0001", message: "movil_no_disponible" }, 409, "movil_no_disponible"],
    [{ code: "P0001", message: "movil_no_vigente" }, 422, "movil_no_vigente"],
    [{ code: "P0001", message: "base_no_vigente" }, 422, "base_no_vigente"],
    [{ code: "P0001", message: "tipo_movil_insuficiente" }, 422, "tipo_movil_insuficiente"],
    [{ code: "P0001", message: "tripulacion_requerida" }, 422, "tripulacion_requerida"],
    [{ code: "P0001", message: "tripulante_duplicado" }, 422, "tripulante_duplicado"],
    [{ code: "P0001", message: "tripulante_invalido" }, 422, "tripulante_invalido"],
    [{ code: "P0001", message: "dotacion_insuficiente" }, 422, "dotacion_insuficiente"],
    [{ code: "P0001", message: "mensaje_desconocido" }, 422, "dato_invalido"],
    [{ code: "P0001", message: "dotacion_no_configurada" }, 500, "error_interno"],
    [{ code: "P0001", message: "hito_despacho_no_configurado" }, 500, "error_interno"],
    [{ code: "22P02", message: "invalid input syntax for type uuid" }, 422, "dato_invalido"],
    [{ code: "XX000", message: "boom" }, 500, "error_interno"],
  ])("traduce %j a %i %s", (error, status, codigo) => {
    expect(traducirErrorDespacho(error)).toEqual({ status, codigo });
  });
});
