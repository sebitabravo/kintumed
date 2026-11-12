import { describe, expect, it } from "vitest";
import { cargarRecintosVigentes } from "./recintos";

type Consulta = { data: unknown; error: unknown };

function clienteFalso(respuesta: Consulta | (() => never)) {
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    order: () => (typeof respuesta === "function" ? respuesta() : Promise.resolve(respuesta)),
  };
  return { from: (tabla: string) => (tabla === "recinto" ? consulta : null) } as never;
}

describe("cargarRecintosVigentes (KIN-020, CU-20)", () => {
  it("devuelve solo id y nombre de los recintos vigentes", async () => {
    const cliente = clienteFalso({
      data: [{ id: 9001, nombre: "Hospital demo" }],
      error: null,
    });
    expect(await cargarRecintosVigentes(cliente)).toEqual({
      ok: true,
      recintos: [{ id: 9001, nombre: "Hospital demo" }],
    });
  });

  it("devuelve ok false si la consulta responde con error", async () => {
    const cliente = clienteFalso({ data: null, error: { message: "fallo" } });
    expect(await cargarRecintosVigentes(cliente)).toEqual({ ok: false });
  });

  it("devuelve ok false si el cliente lanza, para que la ficha siga visible", async () => {
    const cliente = clienteFalso(() => {
      throw new TypeError("sin cliente");
    });
    expect(await cargarRecintosVigentes(cliente)).toEqual({ ok: false });
  });
});
