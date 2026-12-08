import { describe, expect, it } from "vitest";
import { esquemaNuevaClave, esquemaSolicitudRecuperacion } from "./recuperacion";

describe("esquemaSolicitudRecuperacion", () => {
  it("acepta un correo válido y rechaza propiedades adicionales", () => {
    expect(esquemaSolicitudRecuperacion.safeParse({ email: "persona@kintumed.test" }).success).toBe(true);
    expect(esquemaSolicitudRecuperacion.safeParse({ email: "no-es-correo" }).success).toBe(false);
    expect(esquemaSolicitudRecuperacion.safeParse({ email: "persona@kintumed.test", rol: "admin" }).success)
      .toBe(false);
  });
});

describe("esquemaNuevaClave", () => {
  it("valida longitud y confirmación sin pedir la clave anterior", () => {
    expect(esquemaNuevaClave.safeParse({
      claveNueva: "nueva-clave-segura-2026",
      confirmacion: "nueva-clave-segura-2026",
    }).success).toBe(true);
    expect(esquemaNuevaClave.safeParse({ claveNueva: "corta", confirmacion: "corta" }).success).toBe(false);
    expect(esquemaNuevaClave.safeParse({ claveNueva: "nueva-clave-segura-2026", confirmacion: "distinta" })
      .success).toBe(false);
  });
});
