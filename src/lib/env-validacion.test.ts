import { describe, expect, it } from "vitest";
import { validarEntornoServidor } from "./env-validacion";

describe("validarEntornoServidor", () => {
  it("acepta configuración local HTTP con clave HMAC de al menos 16 caracteres", () => {
    const res = validarEntornoServidor({
      urlSupabase: "http://127.0.0.1:54331",
      claveAnon: "anon-local-sintetica",
      claveServiceRole: "service-role-local-sintetica",
      claveHmacAuditoria: "clave-hmac-local-16",
      produccion: false,
    });
    expect(res).toEqual({ ok: true, errores: [] });
  });

  it("rechaza HTTP, localhost y clave HMAC corta en producción", () => {
    const res = validarEntornoServidor({
      urlSupabase: "http://127.0.0.1:54331",
      claveAnon: "anon-igual",
      claveServiceRole: "anon-igual",
      claveHmacAuditoria: "muy-corta",
      produccion: true,
    });
    expect(res.ok).toBe(false);
    expect(res.errores).toEqual(
      expect.arrayContaining([
        expect.stringContaining("HTTPS"),
        expect.stringContaining("localhost"),
        expect.stringContaining("idénticas"),
        expect.stringContaining("32 caracteres"),
      ]),
    );
  });

  it("acepta configuración de producción HTTPS con claves distintas y entropía suficiente", () => {
    const res = validarEntornoServidor({
      urlSupabase: "https://proyecto.supabase.co",
      claveAnon: "anon-prod-sintetica",
      claveServiceRole: "service-role-prod-sintetica",
      claveHmacAuditoria: "a".repeat(64),
      produccion: true,
    });
    expect(res).toEqual({ ok: true, errores: [] });
  });
});
