import { describe, expect, it } from "vitest";
import { avisoCambioClave, avisoRecuperacion, AVISOS_CAMBIO_CLAVE } from "./avisos";

// Todo código que el endpoint o el servicio pueden devolver debe tener mensaje; si falta, la pantalla queda en blanco.
const CODIGOS_DEVUELTOS = [
  "clave_actual_incorrecta",
  "clave_bloqueada",
  "clave_corta",
  "clave_larga",
  "confirmacion_distinta",
  "misma_clave",
  "clave_debil",
  "clave_igual_anterior",
  "datos_invalidos",
  "cuerpo_demasiado_grande",
  "error_interno",
];

describe("avisos de /cuenta/clave", () => {
  it.each(CODIGOS_DEVUELTOS)("tiene mensaje para %s", (codigo) => {
    expect(AVISOS_CAMBIO_CLAVE).toHaveProperty(codigo);
  });

  it("no muestra mensaje para un código desconocido ni para nombres heredados de Object.prototype", () => {
    expect(avisoCambioClave("codigo_inventado")).toBeUndefined();
    expect(avisoCambioClave("constructor")).toBeUndefined();
    expect(avisoCambioClave(null)).toBeUndefined();
  });

  it("escribe los mensajes en registro de usted, sin signos de exclamación", () => {
    for (const mensaje of Object.values(AVISOS_CAMBIO_CLAVE)) {
      expect(mensaje).not.toContain("!");
    }
  });

  it("explica que la clave cambió, pero no se confirmó la revocación global", () => {
    expect(avisoRecuperacion("sesiones_no_revocadas")).toEqual({
      tipo: "error",
      texto: expect.stringContaining("La contraseña se actualizó"),
    });
  });

  it("explica que la clave cambió, pero no se completó el registro de seguridad", () => {
    expect(avisoRecuperacion("cambio_actualizado_incompleto")).toEqual({
      tipo: "error",
      texto: expect.stringContaining("La contraseña se actualizó"),
    });
  });
});
