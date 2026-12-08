import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_RECUPERACION } from "@/lib/supabase/sello-recuperacion";
import { GET } from "./auth/recuperacion";

const USUARIO_ID = "00000000-0000-4000-8000-00000000000b";

describe("GET /auth/recuperacion", () => {
  const verifyOtp = vi.fn();
  const fijarCookie = vi.fn();
  const redirect = vi.fn((destino: string, status = 302) => new Response(null, {
    status,
    headers: { Location: destino },
  }));

  const crearContexto = (query: string): APIContext => {
    const url = new URL(`http://localhost:4321/auth/recuperacion${query}`);
    return {
      url,
      request: new Request(url),
      cookies: { set: fijarCookie },
      locals: { supabase: { auth: { verifyOtp } } },
      redirect,
    } as unknown as APIContext;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    verifyOtp.mockResolvedValue({ data: { user: { id: USUARIO_ID } }, error: null });
  });

  it("no consume el OTP en GET y lleva a una confirmación que exige acción de la persona", async () => {
    const respuesta = await GET(crearContexto("?token_hash=token-opaco&type=recovery"));

    expect(respuesta.status).toBe(303);
    expect(respuesta.headers.get("Location"))
      .toBe("/recuperar-clave?token_hash=token-opaco&type=recovery");
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store");
    expect(respuesta.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(fijarCookie).not.toHaveBeenCalledWith(
      COOKIE_RECUPERACION,
      expect.any(String),
      expect.any(Object),
    );
  });

  it.each(["", "?type=recovery", "?type=signup&token_hash=token-opaco"])(
    "rechaza un enlace incompleto o de otro propósito (%s)", async (query) => {
      const respuesta = await GET(crearContexto(query));

      expect(respuesta.headers.get("Location")).toBe("/recuperar-clave?aviso=enlace_invalido");
      expect(verifyOtp).not.toHaveBeenCalled();
      expect(fijarCookie).not.toHaveBeenCalled();
    },
  );
});
