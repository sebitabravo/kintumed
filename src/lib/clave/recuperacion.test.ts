import { describe, expect, it } from "vitest";
import { esquemaNuevaClave, esquemaSolicitudRecuperacion } from "./recuperacion";

describe("esquemaSolicitudRecuperacion", () => {
  it("acepta un correo válido, recorta espacios/mayúsculas y rechaza propiedades adicionales", () => {
    const normalizado = esquemaSolicitudRecuperacion.safeParse({ email: "  Persona@Kintumed.Test  " });
    expect(normalizado.success).toBe(true);
    if (normalizado.success) expect(normalizado.data.email).toBe("persona@kintumed.test");
    expect(esquemaSolicitudRecuperacion.safeParse({ email: "no-es-correo" }).success).toBe(false);
    expect(esquemaSolicitudRecuperacion.safeParse({ email: "persona@kintumed.test", rol: "admin" }).success)
      .toBe(false);
  });
});

describe("esquemaNuevaClave", () => {
  it("valida longitud en caracteres y bytes UTF-8 sin pedir la clave anterior", () => {
    expect(esquemaNuevaClave.safeParse({
      claveNueva: "nueva-clave-segura-2026",
      confirmacion: "nueva-clave-segura-2026",
    }).success).toBe(true);
    expect(esquemaNuevaClave.safeParse({ claveNueva: "corta", confirmacion: "corta" }).success).toBe(false);
    expect(esquemaNuevaClave.safeParse({ claveNueva: "nueva-clave-segura-2026", confirmacion: "distinta" })
      .success).toBe(false);
    const multibyte = "á".repeat(37);
    const falloBytes = esquemaNuevaClave.safeParse({ claveNueva: multibyte, confirmacion: multibyte });
    expect(falloBytes.success).toBe(false);
    if (!falloBytes.success) expect(falloBytes.error.issues[0]?.message).toBe("clave_larga");
  });
});
