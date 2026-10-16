import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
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
  // Es una clave de prueba explícita, no una credencial.
  const clave = "<clave-hmac-de-prueba>";

  it("produce el mismo HMAC para el mismo correo y clave", () => {
    expect(claveCuenta("operadora@kintumed.local", clave)).toBe(
      claveCuenta("operadora@kintumed.local", clave),
    );
  });

  it("normaliza el correo con trim y minúsculas antes de calcular el HMAC", () => {
    expect(claveCuenta(" Operadora@Kintumed.Local ", clave)).toBe(
      claveCuenta("operadora@kintumed.local", clave),
    );
  });

  it("produce distintos identificadores con claves diferentes", () => {
    expect(claveCuenta("operadora@kintumed.local", clave)).not.toBe(
      claveCuenta("operadora@kintumed.local", "otra-clave-de-prueba"),
    );
  });

  it("usa el vector HMAC-SHA256 esperado y conserva el prefijo sin revelar el correo", () => {
    expect(claveCuenta("operadora@kintumed.local", clave)).toBe(
      "cuenta:a6c3a529721a7186075aa0c1669cb77e774b3bc0f3d4ab759c082348a614856a",
    );
    expect(claveCuenta("operadora@kintumed.local", clave)).not.toContain("operadora");
  });

  it("no coincide con el SHA-256 plano del correo normalizado", () => {
    const sha256Plano = createHash("sha256").update("operadora@kintumed.local").digest("hex");
    expect(claveCuenta("operadora@kintumed.local", clave)).not.toBe(`cuenta:${sha256Plano}`);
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
