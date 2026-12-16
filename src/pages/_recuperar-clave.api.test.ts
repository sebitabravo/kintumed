import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_RECUPERACION } from "@/lib/supabase/sello-recuperacion";
import { POST } from "./api/auth/recuperar-clave";
import { limiteTasaRecuperacionIp } from "@/lib/limite-tasa";

const mocks = vi.hoisted(() => ({
  reservarIntentoLogin: vi.fn(),
  registrarAcceso: vi.fn(),
  direccionCliente: vi.fn(() => "127.0.0.1"),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: () => ({}) }));
vi.mock("@/lib/supabase/bloqueo", () => ({ reservarIntentoLogin: mocks.reservarIntentoLogin }));
vi.mock("@/lib/supabase/auditoria", () => ({
  registrarAcceso: mocks.registrarAcceso,
  direccionCliente: mocks.direccionCliente,
}));

describe("POST /api/auth/recuperar-clave", () => {
  const resetPasswordForEmail = vi.fn();
  const verifyOtp = vi.fn();
  const signOut = vi.fn();
  const fijarCookie = vi.fn();
  const redirect = vi.fn((destino: string, status = 302) => new Response(null, {
    status,
    headers: { Location: destino },
  }));

  const crearContexto = (
    email: string,
    origen = "http://localhost:4321",
    base = "http://localhost:4321",
  ): APIContext => {
    const url = new URL("/api/auth/recuperar-clave", base);
    const formulario = new FormData();
    formulario.set("email", email);
    return {
      url,
      request: new Request(url, { method: "POST", headers: { Origin: origen }, body: formulario }),
      cookies: { set: fijarCookie },
      locals: { supabase: { auth: { resetPasswordForEmail, verifyOtp, signOut } } },
      redirect,
    } as unknown as APIContext;
  };

  const crearContextoConfirmacion = (tokenHash: string, origen = "http://localhost:4321"): APIContext => {
    const url = new URL("/api/auth/recuperar-clave", "http://localhost:4321");
    const formulario = new FormData();
    formulario.set("accion", "confirmar");
    formulario.set("token_hash", tokenHash);
    return {
      url,
      request: new Request(url, { method: "POST", headers: { Origin: origen }, body: formulario }),
      cookies: { set: fijarCookie },
      locals: { supabase: { auth: { resetPasswordForEmail, verifyOtp, signOut } } },
      redirect,
    } as unknown as APIContext;
  };

  beforeEach(() => {
    resetPasswordForEmail.mockReset().mockResolvedValue({ data: {}, error: null });
    verifyOtp.mockReset().mockResolvedValue({
      data: {
        user: {
          id: "00000000-0000-4000-8000-00000000000b",
          app_metadata: { role: "operadora" },
          factors: [],
        },
      },
      error: null,
    });
    signOut.mockReset().mockResolvedValue({ error: null });
    mocks.reservarIntentoLogin.mockReset().mockResolvedValue(true);
    mocks.registrarAcceso.mockReset().mockResolvedValue(undefined);
    fijarCookie.mockReset();
    redirect.mockClear();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "clave-de-prueba-suficientemente-larga");
    vi.stubEnv("AUDIT_HMAC_KEY", "clave-hmac-de-prueba-recuperacion");
    limiteTasaRecuperacionIp.limpiar();
  });

  afterEach(() => vi.unstubAllEnvs());

  it("solicita correo de recuperación con redirect interno, auditoría y respuesta genérica", async () => {
    const respuesta = await POST(crearContexto("  Persona@Kintumed.Test  "));

    expect(respuesta.headers.get("Location")).toBe("/recuperar-clave?aviso=solicitud_enviada");
    expect(resetPasswordForEmail).toHaveBeenCalledWith("persona@kintumed.test", {
      redirectTo: "http://127.0.0.1:4321/auth/recuperacion",
    });
    expect(mocks.reservarIntentoLogin).toHaveBeenCalledTimes(1);
    expect(mocks.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "recuperacion_solicitada", resultado: "exito" }),
    );
  });

  it("limita solicitudes repetidas sin revelar bloqueo ni enviar correo adicional", async () => {
    mocks.reservarIntentoLogin.mockResolvedValueOnce(false);

    const respuesta = await POST(crearContexto("persona@kintumed.test"));

    expect(respuesta.headers.get("Location")).toBe("/recuperar-clave?aviso=solicitud_enviada");
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
    expect(mocks.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "recuperacion_solicitada", resultado: "rechazo" }),
    );
  });

  it("no devuelve estados distintos si Supabase no pudo procesar el correo", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: { code: "smtp_error" } });

    const respuesta = await POST(crearContexto("persona@kintumed.test"));

    expect(respuesta.status).toBe(302);
    expect(respuesta.headers.get("Location")).toBe("/recuperar-clave?aviso=solicitud_enviada");
    expect(consola.mock.calls.flat().join(" ")).not.toContain("persona@kintumed.test");
    consola.mockRestore();
  });

  it("rechaza un origen externo sin llamar a Supabase", async () => {
    const respuesta = await POST(crearContexto("persona@kintumed.test", "https://sitio-ajeno.test"));

    expect(respuesta.status).toBe(403);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("no usa un Host manipulado como destino del correo", async () => {
    await POST(crearContexto("persona@kintumed.test", "https://captura.test", "https://captura.test"));

    expect(resetPasswordForEmail).toHaveBeenCalledWith("persona@kintumed.test", {
      redirectTo: "https://kintumed.vercel.app/auth/recuperacion",
    });
  });

  it("verifica el token de recuperación solo al enviar el formulario de confirmación", async () => {
    const respuesta = await POST(crearContextoConfirmacion("token-opaco"));

    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "token-opaco", type: "recovery" });
    expect(fijarCookie).toHaveBeenCalledWith(
      COOKIE_RECUPERACION,
      expect.stringMatching(/^[\w-]+\.[\w-]+$/),
      expect.objectContaining({ httpOnly: true, sameSite: "strict", path: "/", maxAge: 900 }),
    );
    expect(respuesta.status).toBe(303);
    expect(respuesta.headers.get("Location")).toBe("/cuenta/clave?recuperacion=1");
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store");
    expect(respuesta.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("envía primero a /login/mfa si la cuenta confirmada tiene un factor TOTP verificado", async () => {
    verifyOtp.mockResolvedValueOnce({
      data: {
        user: {
          id: "00000000-0000-4000-8000-00000000000b",
          app_metadata: { role: "admin" },
          factors: [{ id: "f-1", status: "verified", factor_type: "totp" }],
        },
      },
      error: null,
    });

    const respuesta = await POST(crearContextoConfirmacion("token-opaco"));

    expect(fijarCookie).toHaveBeenCalledTimes(1);
    expect(respuesta.status).toBe(303);
    expect(respuesta.headers.get("Location")).toBe("/login/mfa");
  });

  it("cierra la sesión local y rechaza el enlace si la cuenta no tiene rol institucional activo", async () => {
    verifyOtp.mockResolvedValueOnce({
      data: { user: { id: "00000000-0000-4000-8000-00000000000b", app_metadata: {}, factors: [] } },
      error: null,
    });

    const respuesta = await POST(crearContextoConfirmacion("token-opaco"));

    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(fijarCookie).not.toHaveBeenCalled();
    expect(respuesta.headers.get("Location")).toBe("/recuperar-clave?aviso=enlace_invalido");
  });

  it("rechaza una confirmación de origen externo sin consumir el token", async () => {
    const respuesta = await POST(crearContextoConfirmacion("token-opaco", "https://sitio-ajeno.test"));

    expect(respuesta.status).toBe(403);
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(fijarCookie).not.toHaveBeenCalled();
  });

  it("audita intentos fallidos de confirmación sin registrar el token y aplica Cache-Control no-store", async () => {
    verifyOtp.mockResolvedValueOnce({ data: { user: null }, error: { message: "expired" } });
    const respuesta = await POST(crearContextoConfirmacion("token-secreto-no-registrar"));

    expect(respuesta.status).toBe(303);
    expect(respuesta.headers.get("Location")).toBe("/recuperar-clave?aviso=enlace_invalido");
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "recuperacion_confirmada", resultado: "rechazo", usuarioId: null }),
    );
    expect(JSON.stringify(mocks.registrarAcceso.mock.calls)).not.toContain("token-secreto-no-registrar");
  });

  it("limita confirmaciones repetidas desde una IP externa sin llamar verifyOtp y usa PUBLIC_SITE_URL", async () => {
    mocks.direccionCliente.mockReturnValue("198.51.100.44");
    vi.stubEnv("PUBLIC_SITE_URL", "https://traslados.ejemplo.cl/ruta-ignorada");

    await POST(crearContexto("persona@kintumed.test", "https://traslados.ejemplo.cl", "https://traslados.ejemplo.cl"));
    expect(resetPasswordForEmail).toHaveBeenCalledWith("persona@kintumed.test", {
      redirectTo: "https://traslados.ejemplo.cl/auth/recuperacion",
    });

    for (let i = 0; i < 14; i += 1) {
      await POST(crearContextoConfirmacion("token-opaco"));
    }
    verifyOtp.mockClear();
    const limitada = await POST(crearContextoConfirmacion("token-opaco"));
    expect(limitada.status).toBe(303);
    expect(limitada.headers.get("Retry-After")).toBeTruthy();
    expect(verifyOtp).not.toHaveBeenCalled();
    mocks.direccionCliente.mockReturnValue("127.0.0.1");
  });
});
