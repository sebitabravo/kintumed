import { describe, expect, it } from "vitest";
import { cargarDestinoRecinto } from "./destino-entrega";

function clienteFalso(respuesta: { data: unknown; error: unknown } | (() => never)) {
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    maybeSingle: () => (typeof respuesta === "function" ? respuesta() : Promise.resolve(respuesta)),
  };
  return { from: (tabla: string) => (tabla === "atencion_traslado" ? consulta : null) } as never;
}

describe("cargarDestinoRecinto (KIN-020, P-2 de D-105)", () => {
  it("devuelve el destino solicitado de la atención como número", async () => {
    const cliente = clienteFalso({
      data: { solicitud: { destino_solicitado_id: 9002 } },
      error: null,
    });
    expect(await cargarDestinoRecinto(cliente, "550e8400-e29b-41d4-a716-446655440000")).toBe(9002);
  });

  it("devuelve null si la atención o su destino no existen", async () => {
    const cliente = clienteFalso({ data: null, error: null });
    expect(await cargarDestinoRecinto(cliente, "550e8400-e29b-41d4-a716-446655440000")).toBeNull();
  });

  it("devuelve null ante error o excepción, sin romper la ficha", async () => {
    const conError = clienteFalso({ data: null, error: { message: "fallo" } });
    expect(await cargarDestinoRecinto(conError, "550e8400-e29b-41d4-a716-446655440000")).toBeNull();
    const lanza = clienteFalso(() => {
      throw new TypeError("sin cliente");
    });
    expect(await cargarDestinoRecinto(lanza, "550e8400-e29b-41d4-a716-446655440000")).toBeNull();
  });
});
