import { describe, expect, it } from "vitest";
import { claveCuenta } from "@/lib/login";
import { claveSegundoFactor, esquemaCodigoSegundoFactor } from "./codigo";

describe("esquemaCodigoSegundoFactor", () => {
  it("acepta exactamente seis dígitos y descarta espacios en los extremos", () => {
    expect(esquemaCodigoSegundoFactor.safeParse({ codigo: "123456" }).success).toBe(true);
    const resultado = esquemaCodigoSegundoFactor.safeParse({ codigo: " 123456 " });
    expect(resultado.success && resultado.data.codigo).toBe("123456");
  });

  it.each(["12345", "1234567", "12a456", "", "123 456"])("rechaza el código «%s»", (codigo) => {
    expect(esquemaCodigoSegundoFactor.safeParse({ codigo }).success).toBe(false);
  });
});

describe("claveSegundoFactor", () => {
  const CLAVE_HMAC = "<clave-hmac-de-prueba>";

  it("no expone el identificador del usuario y es estable", () => {
    const clave = claveSegundoFactor("11111111-1111-4111-8111-111111111111", CLAVE_HMAC);
    expect(clave).toMatch(/^mfa:[0-9a-f]{64}$/);
    expect(clave).not.toContain("11111111");
    expect(claveSegundoFactor("11111111-1111-4111-8111-111111111111", CLAVE_HMAC)).toBe(clave);
  });

  it("separa a dos usuarios distintos", () => {
    expect(claveSegundoFactor("u-1", CLAVE_HMAC)).not.toBe(claveSegundoFactor("u-2", CLAVE_HMAC));
  });

  it("no comparte contador con el bloqueo de la contraseña", () => {
    expect(claveSegundoFactor("u-1", CLAVE_HMAC)).not.toBe(claveCuenta("u-1", CLAVE_HMAC));
  });
});
