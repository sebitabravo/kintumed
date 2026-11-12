import { describe, expect, it } from "vitest";
import { cargarTiposIncidente } from "./incidentes";

type Consulta = { data: unknown; error: unknown };

function clienteFalso(respuesta: Consulta | (() => never)) {
  const consulta = {
    select: () => consulta,
    order: () => (typeof respuesta === "function" ? respuesta() : Promise.resolve(respuesta)),
  };
  return { from: (tabla: string) => (tabla === "tipo_incidente" ? consulta : null) } as never;
}

describe("cargarTiposIncidente (KIN-019, CU-19)", () => {
  it("devuelve el catálogo como id y nombre, sin columnas adicionales", async () => {
    const cliente = clienteFalso({
      data: [{ id: 1, nombre: "Vómito sintético" }],
      error: null,
    });
    expect(await cargarTiposIncidente(cliente)).toEqual({
      ok: true,
      tipos: [{ id: 1, nombre: "Vómito sintético" }],
    });
  });

  it("devuelve ok false si la consulta responde con error", async () => {
    const cliente = clienteFalso({ data: null, error: { message: "fallo" } });
    expect(await cargarTiposIncidente(cliente)).toEqual({ ok: false });
  });

  it("devuelve ok false si el cliente lanza, para que la ficha siga visible", async () => {
    const cliente = clienteFalso(() => {
      throw new TypeError("sin cliente");
    });
    expect(await cargarTiposIncidente(cliente)).toEqual({ ok: false });
  });
});
