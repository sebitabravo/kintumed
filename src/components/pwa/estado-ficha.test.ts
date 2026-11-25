import { afterEach, describe, expect, it } from "vitest";
import { publicarEstadoFicha, reiniciarEstadosFicha, suscribirEstadoFicha } from "./estado-ficha";

const ATENCION = "00000000-0156-4000-8000-000000000001";

describe("estado compartido de la ficha (issue 156)", () => {
  afterEach(() => {
    reiniciarEstadosFicha();
  });

  it("entrega el estado vigente al suscribirse y avisa solo cuando cambia", () => {
    const recibidos: string[] = [];
    publicarEstadoFicha(ATENCION, "despachada");
    const dejar = suscribirEstadoFicha(ATENCION, (estado) => {
      recibidos.push(estado);
    });

    publicarEstadoFicha(ATENCION, "despachada");
    publicarEstadoFicha(ATENCION, "en_curso");
    dejar();
    publicarEstadoFicha(ATENCION, "entregada");

    expect(recibidos).toEqual(["despachada", "en_curso"]);
  });

  it("no mezcla el estado de otra atención", () => {
    const recibidos: string[] = [];
    suscribirEstadoFicha(ATENCION, (estado) => {
      recibidos.push(estado);
    });
    publicarEstadoFicha("00000000-0156-4000-8000-000000000002", "en_curso");
    expect(recibidos).toEqual([]);
  });
});
