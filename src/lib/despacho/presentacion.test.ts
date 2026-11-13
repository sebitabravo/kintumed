import { describe, expect, it } from "vitest";
import { armarTripulacion, mensajeErrorDespacho } from "./presentacion";

const U1 = "00000000-0050-4000-8000-000000000001";
const U2 = "00000000-0050-4000-8000-000000000002";
const U3 = "00000000-0050-4000-8000-000000000003";

describe("armarTripulacion (CU-07 pasos 3 y 4, D-69)", () => {
  it("acepta un Tango y un Charly y descarta las filas sin funcionario", () => {
    expect(
      armarTripulacion([
        { usuarioId: U1, funcion: "tango" },
        { usuarioId: U2, funcion: "charly" },
        { usuarioId: "", funcion: "otro" },
      ]),
    ).toEqual({
      ok: true,
      tripulacion: [
        { usuarioId: U1, funcion: "tango" },
        { usuarioId: U2, funcion: "charly" },
      ],
    });
  });

  it("exige al menos un funcionario", () => {
    expect(armarTripulacion([{ usuarioId: "", funcion: "tango" }])).toEqual({
      ok: false,
      codigo: "tripulacion_requerida",
    });
  });

  it("rechaza al mismo funcionario repetido", () => {
    expect(
      armarTripulacion([
        { usuarioId: U1, funcion: "tango" },
        { usuarioId: U1, funcion: "charly" },
      ]),
    ).toEqual({ ok: false, codigo: "tripulante_duplicado" });
  });

  it.each([
    ["sin Charly", [{ usuarioId: U1, funcion: "tango" as const }, { usuarioId: U3, funcion: "otro" as const }]],
    ["sin Tango", [{ usuarioId: U2, funcion: "charly" as const }]],
  ])("bloquea la confirmación %s (4a)", (_caso, filas) => {
    expect(armarTripulacion(filas)).toEqual({ ok: false, codigo: "dotacion_insuficiente" });
  });
});

describe("mensajeErrorDespacho", () => {
  it("explica la carrera por el móvil (6a) sin mostrar códigos técnicos", () => {
    const mensaje = mensajeErrorDespacho("movil_no_disponible");
    expect(mensaje).toContain("Elija otro móvil");
    expect(mensaje).not.toContain("movil_no_disponible");
  });

  it("usa el mensaje general para un código desconocido", () => {
    expect(mensajeErrorDespacho("otro_codigo")).toBe(mensajeErrorDespacho("error_interno"));
  });
});
