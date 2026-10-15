import { describe, expect, it } from "vitest";
import {
  MAX_INTENTOS_FALLIDOS,
  MINUTOS_BLOQUEO,
  claveCuenta,
  esquemaLogin,
  estaBloqueada,
  fallosConsecutivos,
  inicioVentanaBloqueo,
} from "./login";

describe("esquemaLogin", () => {
  it("normaliza el correo (trim y minúsculas) y acepta una contraseña no vacía", () => {
    const resultado = esquemaLogin.safeParse({ email: "  Operadora@Kintumed.Local ", password: "x" });
    expect(resultado.success && resultado.data).toEqual({ email: "operadora@kintumed.local", password: "x" });
  });

  it.each([
    [{ email: "", password: "x" }],
    [{ email: "no-es-correo", password: "x" }],
    [{ email: "operadora@kintumed.local", password: "" }],
    [{ email: 42, password: "x" }],
    [{}],
  ])("rechaza datos inválidos %j", (entrada) => {
    expect(esquemaLogin.safeParse(entrada).success).toBe(false);
  });
});

describe("claveCuenta", () => {
  it("es determinista e independiente de mayúsculas y espacios", () => {
    expect(claveCuenta(" Operadora@Kintumed.Local")).toBe(claveCuenta("operadora@kintumed.local"));
  });

  it("no expone el correo en la bitácora: guarda un SHA-256 con prefijo", () => {
    const clave = claveCuenta("operadora@kintumed.local");
    expect(clave).toMatch(/^cuenta:[0-9a-f]{64}$/);
    expect(clave).not.toContain("operadora");
  });

  it("distingue cuentas distintas", () => {
    expect(claveCuenta("a@kintumed.local")).not.toBe(claveCuenta("b@kintumed.local"));
  });
});

describe("fallosConsecutivos y estaBloqueada (CU-01: 5 intentos fallidos, bloqueo temporal)", () => {
  it("cuenta los rechazos más recientes hasta el último éxito", () => {
    expect(fallosConsecutivos(["rechazo", "rechazo", "exito", "rechazo"])).toBe(2);
  });

  it("devuelve 0 sin historial o si el último intento fue exitoso", () => {
    expect(fallosConsecutivos([])).toBe(0);
    expect(fallosConsecutivos(["exito", "rechazo"])).toBe(0);
  });

  it("no bloquea con 4 fallos consecutivos", () => {
    expect(estaBloqueada(Array(MAX_INTENTOS_FALLIDOS - 1).fill("rechazo"))).toBe(false);
  });

  it("bloquea al llegar a 5 fallos consecutivos", () => {
    expect(MAX_INTENTOS_FALLIDOS).toBe(5);
    expect(estaBloqueada(Array(MAX_INTENTOS_FALLIDOS).fill("rechazo"))).toBe(true);
  });

  it("un éxito intermedio reinicia la cuenta", () => {
    expect(estaBloqueada(["rechazo", "rechazo", "exito", "rechazo", "rechazo", "rechazo"])).toBe(false);
  });
});

describe("inicioVentanaBloqueo", () => {
  it("resta la duración del bloqueo a la hora de referencia", () => {
    const ahora = new Date("2026-01-01T12:00:00.000Z");
    expect(inicioVentanaBloqueo(ahora).toISOString()).toBe(
      new Date(ahora.getTime() - MINUTOS_BLOQUEO * 60_000).toISOString(),
    );
  });
});
