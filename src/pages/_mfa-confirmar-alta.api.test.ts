import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearContextoApi } from "../../tests/support/contexto-api";
import { POST as confirmarPost } from "./api/auth/mfa/confirmar-alta";
const auditoria = vi.hoisted(() => ({ registrarAcceso: vi.fn() }));
const bloqueo = vi.hoisted(() => ({ reservarIntentoLogin: vi.fn(), confirmarExitoLogin: vi.fn() }));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/auditoria", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase/auditoria")>()),
  ...auditoria,
}));
vi.mock("@/lib/supabase/bloqueo", () => bloqueo);

const ADMIN = "11111111-1111-4111-8111-111111111111";
const CLAVE_HMAC = "<clave-hmac-de-prueba>";
const SESION_ADMIN = { id: ADMIN, email: "admin@kintumed.local", rol: "admin", user: {} };

const NUEVO = "33333333-3333-4333-8333-333333333333";

describe("POST /api/auth/mfa/confirmar-alta", () => {
  let clienteAuth: { auth: { mfa: { challengeAndVerify: ReturnType<typeof vi.fn> } } };

  beforeEach(() => {
    vi.stubEnv("AUDIT_HMAC_KEY", CLAVE_HMAC);
    auditoria.registrarAcceso.mockReset().mockResolvedValue(undefined);
    clienteAuth = { auth: { mfa: { challengeAndVerify: vi.fn().mockResolvedValue({ data: {}, error: null }) } } };
  });

  const contexto = (formulario: Record<string, string>, mfa = { aal: "aal1", factorVerificado: false }) =>
    crearContextoApi({
      ruta: "/api/auth/mfa/confirmar-alta",
      formulario,
      locals: { user: SESION_ADMIN, mfa, supabase: clienteAuth },
    });

  it("envía a /login/mfa si la sesión aún necesita el segundo factor", async () => {
    const respuesta = await confirmarPost(
      contexto({ factorId: NUEVO, codigo: "123456" }, { aal: "aal1", factorVerificado: true }).context,
    );
    expect(respuesta.headers.get("Location")).toBe("/login/mfa");
    expect(clienteAuth.auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("rechaza un identificador de factor que no es un UUID", async () => {
    const respuesta = await confirmarPost(contexto({ factorId: "no-es-uuid", codigo: "123456" }).context);
    expect(respuesta.headers.get("Location")).toBe("/cuenta/mfa?error=datos_invalidos");
    expect(clienteAuth.auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("un código incorrecto no activa el factor y queda auditado", async () => {
    clienteAuth.auth.mfa.challengeAndVerify.mockResolvedValueOnce({ data: null, error: { status: 400 } });
    const respuesta = await confirmarPost(contexto({ factorId: NUEVO, codigo: "000000" }).context);

    expect(respuesta.headers.get("Location")).toBe("/cuenta/mfa?error=codigo_invalido");
    expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "mfa_alta", resultado: "rechazo" }),
    );
  });

  it("un código correcto activa el factor, audita el alta y vuelve a la cuenta", async () => {
    const respuesta = await confirmarPost(contexto({ factorId: NUEVO, codigo: "123456" }).context);

    expect(clienteAuth.auth.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: NUEVO, code: "123456" });
    expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "mfa_alta", resultado: "exito", usuarioId: ADMIN }),
    );
    expect(respuesta.headers.get("Location")).toBe("/cuenta/mfa?estado=activada");
  });

  it("redirige con servicio_no_disponible si Auth lanza una excepción de red", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    clienteAuth.auth.mfa.challengeAndVerify.mockRejectedValueOnce(new Error("timeout"));
    const respuesta = await confirmarPost(contexto({ factorId: NUEVO, codigo: "123456" }).context);

    expect(respuesta.headers.get("Location")).toBe("/cuenta/mfa?error=servicio_no_disponible");
    consola.mockRestore();
  });
});
