import { describe, expect, it } from "vitest";
import { codigoErrorCuerpo } from "./cuerpo-error";

// El cuerpo de error de la API puede venir vacío, sin JSON o con un error que no es string:
// el helper cae en `undefined` y el llamador usa su mensaje de error interno.
describe("codigoErrorCuerpo", () => {
  it("devuelve el código string que trae el cuerpo, sin descartar campos futuros", () => {
    expect(codigoErrorCuerpo({ error: "estado_invalido" })).toBe("estado_invalido");
    expect(codigoErrorCuerpo({ error: "estado_invalido", detalle: "cualquier cosa" })).toBe("estado_invalido");
  });

  it.each([{}, null, "texto", 5, { error: 5 }, { error: { detalle: "x" } }, { error: ["a"] }])(
    "cae en undefined ante el cuerpo %j",
    (cuerpo) => {
      expect(codigoErrorCuerpo(cuerpo)).toBeUndefined();
    },
  );
});
