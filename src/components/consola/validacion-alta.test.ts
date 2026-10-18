import { describe, expect, it } from "vitest";
import { crearResumenErroresAlta } from "./validacion-alta";

describe("crearResumenErroresAlta", () => {
  it("crea enlaces en el orden visual para los campos inválidos", () => {
    expect(
      crearResumenErroresAlta({
        observaciones: "Verifique las observaciones.",
        claveId: "Seleccione una opción válida.",
      }),
    ).toEqual([
      {
        campo: "claveId",
        etiqueta: "Clave de traslado",
        id: "claveId-error",
        mensaje: "Seleccione una opción válida.",
      },
      {
        campo: "observaciones",
        etiqueta: "Observaciones",
        id: "observaciones-error",
        mensaje: "Verifique las observaciones.",
      },
    ]);
  });

  it("no incluye campos que no tengan un error", () => {
    expect(crearResumenErroresAlta({})).toEqual([]);
  });
});
