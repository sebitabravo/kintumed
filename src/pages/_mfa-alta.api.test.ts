import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearContextoApi } from "../../tests/support/contexto-api";
import { POST as altaPost } from "./api/auth/mfa/alta";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const SESION = { id: ADMIN, email: "admin@kintumed.local", rol: "admin", user: {} };
const QR = "data:image/svg+xml;utf-8,<svg xmlns='http://www.w3.org/2000/svg'/>";

describe("POST /api/auth/mfa/alta", () => {
  let clienteAuth: {
    auth: {
      mfa: { listFactors: ReturnType<typeof vi.fn>; enroll: ReturnType<typeof vi.fn>; unenroll: ReturnType<typeof vi.fn> };
    };
  };

  beforeEach(() => {
    clienteAuth = {
      auth: {
        mfa: {
          listFactors: vi.fn().mockResolvedValue({
            data: {
              totp: [{ id: "vigente", status: "verified", factor_type: "totp" }],
              phone: [],
              all: [
                { id: "pendiente", status: "unverified", factor_type: "totp" },
                { id: "vigente", status: "verified", factor_type: "totp" },
              ],
            },
            error: null,
          }),
          enroll: vi.fn().mockResolvedValue({
            data: { id: "nuevo", totp: { qr_code: QR, secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://" } },
            error: null,
          }),
          unenroll: vi.fn().mockResolvedValue({ data: { id: "x" }, error: null }),
        },
      },
    };
  });

  const contexto = (locals: Record<string, unknown>, origen?: string) =>
    crearContextoApi({ ruta: "/api/auth/mfa/alta", json: {}, origen, locals: { supabase: clienteAuth, ...locals } });

  it("rechaza un origen ajeno", async () => {
    const respuesta = await altaPost(
      contexto({ user: SESION, mfa: { aal: "aal2", factorVerificado: true } }, "https://evil.example").context,
    );
    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ error: "origen_invalido" });
  });

  it("responde 401 sin sesión", async () => {
    const respuesta = await altaPost(contexto({ user: null, mfa: { aal: null, factorVerificado: false } }).context);
    expect(respuesta.status).toBe(401);
  });

  it("no permite enrolar mientras falta el código de un factor ya verificado", async () => {
    const respuesta = await altaPost(contexto({ user: SESION, mfa: { aal: "aal1", factorVerificado: true } }).context);
    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ error: "mfa_requerido" });
    expect(clienteAuth.auth.mfa.enroll).not.toHaveBeenCalled();
  });

  it("retira los factores sin verificar y devuelve el QR y el secreto del nuevo factor", async () => {
    const respuesta = await altaPost(contexto({ user: SESION, mfa: { aal: "aal1", factorVerificado: false } }).context);

    expect(clienteAuth.auth.mfa.unenroll).toHaveBeenCalledWith({ factorId: "pendiente" });
    expect(clienteAuth.auth.mfa.unenroll).not.toHaveBeenCalledWith({ factorId: "vigente" });
    expect(clienteAuth.auth.mfa.enroll).toHaveBeenCalledWith(expect.objectContaining({ factorType: "totp" }));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ factorId: "nuevo", qr: QR, secreto: "JBSWY3DPEHPK3PXP" });
  });

  it("no renderiza un QR que no sea una imagen SVG en data URI", async () => {
    clienteAuth.auth.mfa.enroll.mockResolvedValueOnce({
      data: { id: "nuevo", totp: { qr_code: "javascript:alert(1)", secret: "S", uri: "" } },
      error: null,
    });
    const respuesta = await altaPost(contexto({ user: SESION, mfa: { aal: "aal1", factorVerificado: false } }).context);
    expect(respuesta.status).toBe(502);
    expect(await respuesta.json()).toEqual({ error: "qr_invalido" });
  });

  it("asigna un friendlyName único al enrolar un segundo factor para rotar TOTP", async () => {
    clienteAuth.auth.mfa.listFactors.mockResolvedValueOnce({
      data: {
        totp: [{ id: "vigente", status: "verified", factor_type: "totp", friendly_name: "Kintumed" }],
        phone: [],
        all: [{ id: "vigente", status: "verified", factor_type: "totp", friendly_name: "Kintumed" }],
      },
      error: null,
    });
    const respuesta = await altaPost(contexto({ user: SESION, mfa: { aal: "aal2", factorVerificado: true } }).context);

    expect(respuesta.status).toBe(200);
    expect(clienteAuth.auth.mfa.enroll).toHaveBeenCalledWith({
      factorType: "totp",
      friendlyName: "Kintumed 2",
    });
  });

  it("responde 503 si Auth no lista los factores", async () => {
    clienteAuth.auth.mfa.listFactors.mockResolvedValueOnce({ data: null, error: { status: 0 } });
    const respuesta = await altaPost(contexto({ user: SESION, mfa: { aal: "aal1", factorVerificado: false } }).context);
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({ error: "servicio_no_disponible" });
  });
});
