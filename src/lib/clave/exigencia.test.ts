import { describe, expect, it } from "vitest";
import {
  CLAVE_DEBE_CAMBIAR,
  CODIGO_CAMBIO_CLAVE_REQUERIDO,
  debeCambiarClave,
  esRutaExentaDeCambioClave,
  fijarMarcaCambioClave,
  RUTA_CAMBIO_CLAVE,
} from "./exigencia";

describe("debeCambiarClave", () => {
  it("exige el flag en app_metadata con valor booleano verdadero", () => {
    expect(debeCambiarClave({ app_metadata: { [CLAVE_DEBE_CAMBIAR]: true } })).toBe(true);
  });

  it("no tiene efecto con valores que no sean true exacto", () => {
    expect(debeCambiarClave({ app_metadata: { [CLAVE_DEBE_CAMBIAR]: false } })).toBe(false);
    expect(debeCambiarClave({ app_metadata: { [CLAVE_DEBE_CAMBIAR]: "true" } })).toBe(false);
    expect(debeCambiarClave({ app_metadata: { [CLAVE_DEBE_CAMBIAR]: 1 } })).toBe(false);
  });

  it("no lee user_metadata: el usuario puede editarlo", () => {
    const editable = { user_metadata: { [CLAVE_DEBE_CAMBIAR]: true } } as unknown as { app_metadata?: unknown };
    expect(debeCambiarClave(editable)).toBe(false);
  });

  it("es falso sin usuario o sin app_metadata", () => {
    expect(debeCambiarClave(null)).toBe(false);
    expect(debeCambiarClave(undefined)).toBe(false);
    expect(debeCambiarClave({})).toBe(false);
  });
});

describe("esRutaExentaDeCambioClave", () => {
  it.each([
    "/cuenta/clave",
    "/cuenta/clave/",
    "/api/cuenta/clave",
    "/api/cuenta/recuperacion",
    "/logout",
    "/api/auth/logout",
  ])("permite %s mientras la clave está vencida", (ruta) => {
    expect(esRutaExentaDeCambioClave(ruta)).toBe(true);
  });

  it.each([
    "/",
    "/consola",
    "/pwa",
    "/admin/usuarios",
    "/cuenta/mfa",
    "/api/cuenta",
    "/api/cuenta/clave/otra",
    "/cuenta/claveX",
  ])("bloquea %s mientras la clave está vencida", (ruta) => {
    expect(esRutaExentaDeCambioClave(ruta)).toBe(false);
  });
});

describe("fijarMarcaCambioClave", () => {
  it("devuelve un objeto nuevo con la marca en false sin tocar los demás campos", () => {
    const original = { role: "admin", [CLAVE_DEBE_CAMBIAR]: true };
    const resultado = fijarMarcaCambioClave(original, false);
    expect(resultado).toEqual({ role: "admin", [CLAVE_DEBE_CAMBIAR]: false });
    expect(original[CLAVE_DEBE_CAMBIAR]).toBe(true);
  });

  it("marca la cuenta sin perder el rol", () => {
    expect(fijarMarcaCambioClave({ role: "operadora" }, true)).toEqual({
      role: "operadora",
      [CLAVE_DEBE_CAMBIAR]: true,
    });
  });

  it("acepta app_metadata ausente", () => {
    expect(fijarMarcaCambioClave(undefined, true)).toEqual({ [CLAVE_DEBE_CAMBIAR]: true });
  });
});

describe("constantes del contrato", () => {
  it("fija la ruta y el código que usan el middleware y la API", () => {
    expect(RUTA_CAMBIO_CLAVE).toBe("/cuenta/clave");
    expect(CODIGO_CAMBIO_CLAVE_REQUERIDO).toBe("cambio_clave_requerido");
  });
});

describe("sincronización con la clave vencida", () => {
  it("deja sincronizar a la tripulación: lo ya registrado sin conexión no debe quedar en revisión", () => {
    expect(esRutaExentaDeCambioClave("/api/sync")).toBe(true);
  });
});
