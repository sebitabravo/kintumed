import { describe, expect, it } from "vitest";
import { crearSelloRecuperacion, validarSelloRecuperacion } from "./sello-recuperacion";

const ID = "00000000-0000-4000-8000-00000000000b";
const CLAVE = "clave-de-prueba-suficientemente-larga";
const AHORA = Date.UTC(2026, 11, 6, 12, 0, 0);

describe("sello de recuperación de contraseña", () => {
  it("vincula la ventana de recuperación a una cuenta y una firma HMAC", () => {
    const sello = crearSelloRecuperacion(ID, AHORA + 15 * 60_000, CLAVE);

    expect(validarSelloRecuperacion(sello, ID, AHORA, CLAVE)).toBe(true);
    expect(validarSelloRecuperacion(sello, "00000000-0000-4000-8000-00000000000c", AHORA, CLAVE)).toBe(false);
  });

  it("rechaza sellos vencidos o modificados", () => {
    const sello = crearSelloRecuperacion(ID, AHORA + 60_000, CLAVE);

    expect(validarSelloRecuperacion(sello, ID, AHORA + 60_001, CLAVE)).toBe(false);
    expect(validarSelloRecuperacion(`${sello}x`, ID, AHORA, CLAVE)).toBe(false);
  });
});
