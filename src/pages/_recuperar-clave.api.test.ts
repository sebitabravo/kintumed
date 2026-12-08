import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_RECUPERACION } from "@/lib/supabase/sello-recuperacion";
import { POST } from "./api/auth/recuperar-clave";

describe("POST /api/auth/recuperar-clave", () => {
  const resetPasswordForEmail = vi.fn();
  const verifyOtp = vi.fn();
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
        locals: { supabase: { auth: { resetPasswordForEmail, verifyOtp } } },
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
      locals: { supabase: { auth: { resetPasswordForEmail, verifyOtp } } },
      redirect,
    } as unknown as APIContext;
  };

  beforeEach(() => {
    resetPasswordForEmail.mockReset().mockResolvedValue({ data: {}, error: null });
    verifyOtp.mockReset().mockResolvedValue({ data: { user: { id: "00000000-0000-4000-8000-00000000000b" } }, error: null });
    fijarCookie.mockReset();
    redirect.mockClear();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "clave-de-prueba-suficientemente-larga");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("solicita correo de recuperación con redirect interno y respuesta genérica", async () => {
    const respuesta = await POST(crearContexto("persona@kintumed.test"));

    expect(respuesta.headers.get("Location")).toBe("/recuperar-clave?aviso=solicitud_enviada");
    expect(resetPasswordForEmail).toHaveBeenCalledWith("persona@kintumed.test", {
      redirectTo: "http://127.0.0.1:4321/auth/recuperacion",
    });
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

  it("rechaza una confirmación de origen externo sin consumir el token", async () => {
    const respuesta = await POST(crearContextoConfirmacion("token-opaco", "https://sitio-ajeno.test"));

    expect(respuesta.status).toBe(403);
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(fijarCookie).not.toHaveBeenCalled();
  });
});
