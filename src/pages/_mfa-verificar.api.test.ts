import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearContextoApi } from "../../tests/support/contexto-api";
import { claveSegundoFactor } from "@/lib/mfa/codigo";
import { POST as verificarPost } from "./api/auth/mfa/verificar";
const auditoria = vi.hoisted(() => ({ registrarAcceso: vi.fn() }));
const bloqueo = vi.hoisted(() => ({ reservarIntentoLogin: vi.fn(), confirmarExitoLogin: vi.fn() }));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/auditoria", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase/auditoria")>()),
  ...auditoria,
}));
vi.mock("@/lib/supabase/bloqueo", () => bloqueo);

const ADMIN = "11111111-1111-4111-8111-111111111111";
const FACTOR = "22222222-2222-4222-8222-222222222222";
const CLAVE_HMAC = "<clave-hmac-de-prueba>";
const SESION_ADMIN = { id: ADMIN, email: "admin@kintumed.local", rol: "admin", user: {} };

describe("POST /api/auth/mfa/verificar (segundo factor del login)", () => {
  let clienteAuth: {
    auth: {
      mfa: { listFactors: ReturnType<typeof vi.fn>; challengeAndVerify: ReturnType<typeof vi.fn> };
      signOut: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(() => {
    vi.stubEnv("AUDIT_HMAC_KEY", CLAVE_HMAC);
    auditoria.registrarAcceso.mockReset().mockResolvedValue(undefined);
    bloqueo.reservarIntentoLogin.mockReset().mockResolvedValue(true);
    bloqueo.confirmarExitoLogin.mockReset().mockResolvedValue(undefined);
    clienteAuth = {
      auth: {
        mfa: {
          listFactors: vi.fn().mockResolvedValue({
            data: { totp: [{ id: FACTOR, status: "verified" }], phone: [], all: [] },
            error: null,
          }),
          challengeAndVerify: vi.fn().mockResolvedValue({ data: {}, error: null }),
        },
        signOut: vi.fn().mockResolvedValue({ error: null }),
      },
    };
  });

  const contexto = (formulario: Record<string, string>, extra: Record<string, unknown> = {}) =>
    crearContextoApi({
      ruta: "/api/auth/mfa/verificar",
      formulario,
      locals: {
        user: SESION_ADMIN,
        mfa: { aal: "aal1", factorVerificado: true },
        supabase: clienteAuth,
        ...extra,
      },
    });

  it("rechaza un origen ajeno sin tocar Auth", async () => {
    const { context } = crearContextoApi({
      ruta: "/api/auth/mfa/verificar",
      formulario: { codigo: "123456" },
      origen: "https://evil.example",
      locals: { user: SESION_ADMIN, mfa: { aal: "aal1", factorVerificado: true }, supabase: clienteAuth },
    });
    const respuesta = await verificarPost(context);

    expect(respuesta.headers.get("Location")).toBe("/login/mfa?error=origen_invalido");
    expect(clienteAuth.auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("exige un código de seis dígitos antes de llamar a Auth", async () => {
    const { context } = contexto({ codigo: "12ab" });
    const respuesta = await verificarPost(context);

    expect(respuesta.headers.get("Location")).toBe("/login/mfa?error=codigo_invalido");
    expect(clienteAuth.auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("manda a /login a quien no tiene sesión", async () => {
    const { context } = crearContextoApi({
      ruta: "/api/auth/mfa/verificar",
      formulario: { codigo: "123456" },
      locals: { user: null, mfa: { aal: null, factorVerificado: false }, supabase: clienteAuth },
    });
    expect((await verificarPost(context)).headers.get("Location")).toBe("/login");
  });

  it("no verifica de nuevo una sesión que ya está en aal2", async () => {
    const { context } = contexto({ codigo: "123456" }, { mfa: { aal: "aal2", factorVerificado: true } });
    const respuesta = await verificarPost(context);

    expect(respuesta.headers.get("Location")).toBe("/admin");
    expect(clienteAuth.auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("lleva a la vista del rol sin página intermedia al aceptar el código", async () => {
    const { context } = contexto({ codigo: "123456" }, { user: { ...SESION_ADMIN, rol: "operadora" } });

    expect((await verificarPost(context)).headers.get("Location")).toBe("/consola/solicitudes");
  });

  it("bloquea tras los intentos fallidos y audita el rechazo sin consultar el código", async () => {
    bloqueo.reservarIntentoLogin.mockResolvedValueOnce(false);
    const { context } = contexto({ codigo: "123456" });
    const respuesta = await verificarPost(context);

    expect(respuesta.headers.get("Location")).toBe("/login/mfa?error=bloqueo_temporal");
    expect(clienteAuth.auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
    expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "mfa_verificar", resultado: "rechazo", usuarioId: ADMIN }),
    );
  });

  it("un código incorrecto no completa la sesión y queda auditado", async () => {
    clienteAuth.auth.mfa.challengeAndVerify.mockResolvedValueOnce({
      data: null,
      error: { status: 400, message: "Invalid TOTP code entered" },
    });
    const respuesta = await verificarPost(contexto({ codigo: "000000" }).context);

    expect(respuesta.headers.get("Location")).toBe("/login/mfa?error=codigo_invalido");
    expect(bloqueo.confirmarExitoLogin).not.toHaveBeenCalled();
    expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "mfa_verificar", resultado: "rechazo" }),
    );
  });

  it("un código correcto audita el éxito, limpia el contador y lleva a la vista del rol", async () => {
    const respuesta = await verificarPost(contexto({ codigo: "123456" }).context);

    expect(respuesta.headers.get("Location")).toBe("/admin");
    expect(clienteAuth.auth.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: FACTOR, code: "123456" });
    expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "mfa_verificar", resultado: "exito", usuarioId: ADMIN }),
    );
    expect(bloqueo.confirmarExitoLogin).toHaveBeenCalledWith(
      expect.anything(),
      claveSegundoFactor(ADMIN, CLAVE_HMAC),
    );
  });

  it("pide intentar de nuevo si Auth no responde", async () => {
    clienteAuth.auth.mfa.challengeAndVerify.mockResolvedValueOnce({ data: null, error: { status: 0 } });
    const respuesta = await verificarPost(contexto({ codigo: "123456" }).context);

    expect(respuesta.headers.get("Location")).toBe("/login/mfa?error=servicio_no_disponible");
  });

  it("revoca solo la sesión local si no puede auditar el éxito", async () => {
    auditoria.registrarAcceso.mockRejectedValueOnce(new Error("sin conexión"));
    const respuesta = await verificarPost(contexto({ codigo: "123456" }).context);

    expect(clienteAuth.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(respuesta.headers.get("Location")).toBe("/login/mfa?error=servicio_no_disponible");
  });

  it("acepta el código de un segundo factor TOTP verificado durante la rotación", async () => {
    const FACTOR_2 = "33333333-3333-4333-8333-333333333333";
    clienteAuth.auth.mfa.listFactors.mockResolvedValueOnce({
      data: {
        totp: [
          { id: FACTOR, status: "verified" },
          { id: FACTOR_2, status: "verified" },
        ],
        phone: [],
        all: [],
      },
      error: null,
    });
    clienteAuth.auth.mfa.challengeAndVerify
      .mockResolvedValueOnce({ data: null, error: { status: 400, message: "Invalid TOTP code entered" } })
      .mockResolvedValueOnce({ data: {}, error: null });

    const respuesta = await verificarPost(contexto({ codigo: "654321" }).context);

    expect(clienteAuth.auth.mfa.challengeAndVerify).toHaveBeenNthCalledWith(1, { factorId: FACTOR, code: "654321" });
    expect(clienteAuth.auth.mfa.challengeAndVerify).toHaveBeenNthCalledWith(2, { factorId: FACTOR_2, code: "654321" });
    expect(respuesta.headers.get("Location")).toBe("/admin");
  });

  it("redirige a /cuenta/clave?recuperacion=1 tras verificar MFA en una sesión de recuperación", async () => {
    const respuesta = await verificarPost(
      contexto({ codigo: "123456" }, { sesionRecuperacion: true }).context,
    );

    expect(respuesta.headers.get("Location")).toBe("/cuenta/clave?recuperacion=1");
  });
});
