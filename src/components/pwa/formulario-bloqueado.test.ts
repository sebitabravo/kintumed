import { describe, expect, it } from "vitest";
import { deshabilitarControles } from "./formulario-bloqueado";

describe("formulario bloqueado tras recarga (issue 156)", () => {
  it("vuelve a deshabilitar controles que el navegador restauró habilitados", () => {
    const controles = [{ disabled: false }, { disabled: false }];
    deshabilitarControles(controles);
    expect(controles.every((control) => control.disabled)).toBe(true);
  });
});
