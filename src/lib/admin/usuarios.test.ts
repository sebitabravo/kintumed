import { describe, expect, it } from "vitest";
import { esquemaCambioCuenta, esquemaCrearCuenta } from "./usuarios";

const CUENTA_VALIDA = {
  correo: "operadora.sintetica@kintumed.test",
  contrasenaInicial: "clave-inicial-123",
  rol: "operadora",
  nombreVisible: "Operadora sintética 1",
};

describe("esquemaCrearCuenta", () => {
  it("acepta una cuenta con correo, contraseña inicial de 12 o más caracteres, rol y nombre", () => {
    expect(esquemaCrearCuenta.safeParse(CUENTA_VALIDA).success).toBe(true);
  });

  it("rechaza un correo mal formado", () => {
    expect(esquemaCrearCuenta.safeParse({ ...CUENTA_VALIDA, correo: "no-es-correo" }).success).toBe(false);
  });

  it("rechaza una contraseña inicial de menos de 12 caracteres", () => {
    expect(esquemaCrearCuenta.safeParse({ ...CUENTA_VALIDA, contrasenaInicial: "corta-123" }).success).toBe(false);
  });

  it("rechaza un rol fuera del catálogo de roles", () => {
    expect(esquemaCrearCuenta.safeParse({ ...CUENTA_VALIDA, rol: "superusuario" }).success).toBe(false);
  });

  it("rechaza un nombre vacío o de más de 80 caracteres", () => {
    expect(esquemaCrearCuenta.safeParse({ ...CUENTA_VALIDA, nombreVisible: "   " }).success).toBe(false);
    expect(esquemaCrearCuenta.safeParse({ ...CUENTA_VALIDA, nombreVisible: "a".repeat(81) }).success).toBe(false);
  });

  it("rechaza campos no declarados", () => {
    expect(esquemaCrearCuenta.safeParse({ ...CUENTA_VALIDA, rolId: 1 }).success).toBe(false);
  });
});

describe("esquemaCambioCuenta", () => {
  it("acepta cambiar solo el rol o solo el estado activo", () => {
    expect(esquemaCambioCuenta.safeParse({ rol: "jefatura" }).success).toBe(true);
    expect(esquemaCambioCuenta.safeParse({ activo: false }).success).toBe(true);
  });

  it("rechaza un cambio vacío", () => {
    expect(esquemaCambioCuenta.safeParse({}).success).toBe(false);
  });

  it("rechaza un rol desconocido", () => {
    expect(esquemaCambioCuenta.safeParse({ rol: "root" }).success).toBe(false);
  });
});
