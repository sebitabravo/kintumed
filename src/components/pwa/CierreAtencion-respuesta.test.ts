import { expect, it } from "vitest";
import { estadoPrimerResultado } from "./CierreAtencion";

// El cierre directo consume solo `resultados[0].estado` del cuerpo JSON de /api/sync: la forma se
// valida con Zod y cualquier cuerpo que no la cumpla se lee como «sin estado», de modo que la
// respuesta cae en el mensaje de envío directo fallido (cuerpos `{}`, `null`, HTML y estado de
// tipo incorrecto).
it("lee el estado del primer resultado", () => {
  expect(estadoPrimerResultado({ resultados: [{ estado: "aceptado" }] })).toBe("aceptado");
  expect(estadoPrimerResultado({ resultados: [{ estado: "duplicado" }] })).toBe("duplicado");
});

it("tolera campos extra en el cuerpo y en el resultado", () => {
  expect(estadoPrimerResultado({ resultados: [{ estado: "aceptado", detalle: 1 }], otros: "x" })).toBe("aceptado");
});

it("devuelve undefined cuando el cuerpo no cumple la forma", () => {
  expect(estadoPrimerResultado({})).toBeUndefined();
  expect(estadoPrimerResultado({ resultados: [] })).toBeUndefined();
  expect(estadoPrimerResultado({ resultados: "no" })).toBeUndefined();
  expect(estadoPrimerResultado({ resultados: [{ estado: 5 }] })).toBeUndefined();
  expect(estadoPrimerResultado([1, 2])).toBeUndefined();
  expect(estadoPrimerResultado(5)).toBeUndefined();
});

it("devuelve undefined para JSON no parseable (null) y HTML de error", () => {
  expect(estadoPrimerResultado(null)).toBeUndefined();
  expect(estadoPrimerResultado("<html>Internal Server Error</html>")).toBeUndefined();
});
