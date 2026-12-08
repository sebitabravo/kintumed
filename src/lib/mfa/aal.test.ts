import { describe, expect, it } from "vitest";
import {
  esSesionRecuperacion,
  esUltimoFactorAdmin,
  leerNivelAal,
  requiereConfinamientoRecuperacion,
  requiereEnrolamientoAdmin,
  requiereVerificacionSegundoFactor,
  tieneFactorVerificado,
} from "./aal";

const base64Url = (objeto: unknown): string =>
  Buffer.from(JSON.stringify(objeto), "utf8").toString("base64url");

const tokenCon = (payload: Record<string, unknown>): string =>
  `${base64Url({ alg: "HS256", typ: "JWT" })}.${base64Url(payload)}.firma-de-prueba`;

describe("leerNivelAal", () => {
  it("lee el claim aal del payload del access token", () => {
    expect(leerNivelAal(tokenCon({ sub: "u-1", aal: "aal2" }))).toBe("aal2");
    expect(leerNivelAal(tokenCon({ sub: "u-1", aal: "aal1" }))).toBe("aal1");
  });

  it("devuelve null cuando el claim falta o no es un nivel conocido", () => {
    expect(leerNivelAal(tokenCon({ sub: "u-1" }))).toBeNull();
    expect(leerNivelAal(tokenCon({ sub: "u-1", aal: "aal3" }))).toBeNull();
  });

  it("devuelve null para tokens ausentes o mal formados (falla cerrado)", () => {
    expect(leerNivelAal(null)).toBeNull();
    expect(leerNivelAal(undefined)).toBeNull();
    expect(leerNivelAal("")).toBeNull();
    expect(leerNivelAal("no-es-un-jwt")).toBeNull();
    expect(leerNivelAal("a.!!!.c")).toBeNull();
  });
});

describe("tieneFactorVerificado", () => {
  it("es verdadero solo si hay al menos un factor con estado verified", () => {
    expect(tieneFactorVerificado([{ status: "verified" }])).toBe(true);
    expect(tieneFactorVerificado([{ status: "unverified" }, { status: "verified" }])).toBe(true);
  });

  it("es falso sin factores, con factores sin verificar o sin lista", () => {
    expect(tieneFactorVerificado([])).toBe(false);
    expect(tieneFactorVerificado([{ status: "unverified" }])).toBe(false);
    expect(tieneFactorVerificado(undefined)).toBe(false);
    expect(tieneFactorVerificado(null)).toBe(false);
  });
});

describe("requiereVerificacionSegundoFactor", () => {
  const conFactor = { factorVerificado: true };

  it("exige el código a cualquier rol con factor verificado y sesión aal1", () => {
    expect(requiereVerificacionSegundoFactor({ ruta: "/consola", aal: "aal1", ...conFactor })).toBe(true);
    expect(requiereVerificacionSegundoFactor({ ruta: "/pwa", aal: "aal1", ...conFactor })).toBe(true);
    expect(requiereVerificacionSegundoFactor({ ruta: "/cuenta/mfa", aal: "aal1", ...conFactor })).toBe(true);
    expect(requiereVerificacionSegundoFactor({ ruta: "/api/bandeja", aal: "aal1", ...conFactor })).toBe(true);
  });

  it("deja pasar la propia pantalla del código y el cierre de sesión", () => {
    for (const ruta of ["/login/mfa", "/api/auth/mfa/verificar", "/logout", "/api/auth/logout"]) {
      expect(requiereVerificacionSegundoFactor({ ruta, aal: "aal1", ...conFactor }), ruta).toBe(false);
    }
  });

  it("no exige nada con sesión aal2 o sin factor verificado", () => {
    expect(requiereVerificacionSegundoFactor({ ruta: "/consola", aal: "aal2", ...conFactor })).toBe(false);
    expect(requiereVerificacionSegundoFactor({ ruta: "/consola", aal: "aal1", factorVerificado: false })).toBe(false);
  });

  it("trata un nivel desconocido como aal1 (falla cerrado)", () => {
    expect(requiereVerificacionSegundoFactor({ ruta: "/consola", aal: null, ...conFactor })).toBe(true);
  });
});

describe("requiereEnrolamientoAdmin", () => {
  it("exige enrolar un factor al admin sin factor en /admin y /api/admin", () => {
    for (const ruta of ["/admin", "/admin/usuarios", "/api/admin/usuarios", "/api/admin/catalogos/recinto/1/vigencia"]) {
      expect(requiereEnrolamientoAdmin({ rol: "admin", ruta, aal: "aal1", factorVerificado: false }), ruta).toBe(true);
    }
  });

  it("bloquea rutas operativas y de API al admin sin factor (consola, PWA, token y exportación)", () => {
    for (const ruta of [
      "/consola",
      "/pwa",
      "/api/bandeja",
      "/api/exportacion",
      "/api/auth/token",
      "/cuenta",
    ]) {
      expect(requiereEnrolamientoAdmin({ rol: "admin", ruta, aal: "aal1", factorVerificado: false }), ruta).toBe(true);
    }
  });

  it("deja abiertas solo el enrolamiento MFA, cambio de clave y cierre de sesión al admin sin factor", () => {
    for (const ruta of [
      "/cuenta/mfa",
      "/api/auth/mfa/alta",
      "/api/auth/mfa/confirmar-alta",
      "/cuenta/clave",
      "/api/cuenta/clave",
      "/api/cuenta/recuperacion",
      "/logout",
      "/api/auth/logout",
    ]) {
      expect(requiereEnrolamientoAdmin({ rol: "admin", ruta, aal: "aal1", factorVerificado: false }), ruta).toBe(false);
    }
  });

  it("no afecta a otros roles aunque entren a rutas de administración de auditoría", () => {
    expect(
      requiereEnrolamientoAdmin({ rol: "jefatura", ruta: "/admin/auditoria", aal: "aal1", factorVerificado: false }),
    ).toBe(false);
  });

  it("no exige enrolar al admin que ya tiene sesión aal2 o factor verificado", () => {
    expect(requiereEnrolamientoAdmin({ rol: "admin", ruta: "/admin", aal: "aal2", factorVerificado: false })).toBe(false);
    expect(requiereEnrolamientoAdmin({ rol: "admin", ruta: "/admin", aal: "aal1", factorVerificado: true })).toBe(false);
  });
});

describe("esUltimoFactorAdmin", () => {
  it("impide que un administrador quite su único factor verificado", () => {
    expect(esUltimoFactorAdmin("admin", 1)).toBe(true);
  });

  it("permite quitar un factor cuando el administrador conserva otro", () => {
    expect(esUltimoFactorAdmin("admin", 2)).toBe(false);
  });

  it("no limita a los roles que no exigen segundo factor", () => {
    expect(esUltimoFactorAdmin("operadora", 1)).toBe(false);
  });
});

describe("esSesionRecuperacion y confinamiento", () => {
  it("detecta un token emitido por recuperación sin autenticación por contraseña", () => {
    expect(esSesionRecuperacion(tokenCon({ sub: "u", amr: [{ method: "recovery", timestamp: 1 }] }))).toBe(true);
    expect(
      esSesionRecuperacion(
        tokenCon({ sub: "u", amr: [{ method: "recovery", timestamp: 1 }, { method: "totp", timestamp: 2 }] }),
      ),
    ).toBe(true);
  });

  it("no marca como recuperación una sesión normal de contraseña ni un token mal formado", () => {
    expect(esSesionRecuperacion(tokenCon({ sub: "u", amr: [{ method: "password", timestamp: 1 }] }))).toBe(false);
    expect(
      esSesionRecuperacion(
        tokenCon({ sub: "u", amr: [{ method: "recovery", timestamp: 1 }, { method: "password", timestamp: 2 }] }),
      ),
    ).toBe(false);
    expect(esSesionRecuperacion(tokenCon({ sub: "u" }))).toBe(false);
    expect(esSesionRecuperacion(null)).toBe(false);
    expect(esSesionRecuperacion("invalido")).toBe(false);
  });

  it("confina la sesión de recuperación a cambio de clave y cierre de sesión", () => {
    for (const ruta of ["/consola", "/pwa", "/admin", "/cuenta", "/cuenta/mfa", "/api/bandeja", "/api/auth/token"]) {
      expect(
        requiereConfinamientoRecuperacion({
          recuperacionActiva: true,
          ruta,
          aal: "aal1",
          factorVerificado: false,
        }),
        ruta,
      ).toBe(true);
    }
    for (const ruta of ["/cuenta/clave", "/api/cuenta/recuperacion", "/logout", "/api/auth/logout"]) {
      expect(
        requiereConfinamientoRecuperacion({
          recuperacionActiva: true,
          ruta,
          aal: "aal1",
          factorVerificado: false,
        }),
        ruta,
      ).toBe(false);
    }
  });
});
