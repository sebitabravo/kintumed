import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearContextoApi } from "../../tests/support/contexto-api";
import { POST as bajaPost } from "./api/auth/mfa/baja";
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

const SEGUNDO = "44444444-4444-4444-8444-444444444444";

describe("POST /api/auth/mfa/baja", () => {
  let clienteAuth: {
    auth: {
      mfa: { listFactors: ReturnType<typeof vi.fn>; unenroll: ReturnType<typeof vi.fn> };
      refreshSession: ReturnType<typeof vi.fn>;
    };
  };

  const factores = (...ids: string[]) => ({
    data: { totp: ids.map((id) => ({ id, status: "verified" })), phone: [], all: [] },
    error: null,
  });

  beforeEach(() => {
    vi.stubEnv("AUDIT_HMAC_KEY", CLAVE_HMAC);
    auditoria.registrarAcceso.mockReset().mockResolvedValue(undefined);
    clienteAuth = {
      auth: {
        mfa: {
          listFactors: vi.fn().mockResolvedValue(factores(FACTOR, SEGUNDO)),
          unenroll: vi.fn().mockResolvedValue({ data: { id: FACTOR }, error: null }),
        },
        refreshSession: vi.fn().mockResolvedValue({ data: {}, error: null }),
      },
    };
  });

  const contexto = (
    formulario: Record<string, string>,
    opciones: { user?: unknown; mfa?: { aal: string | null; factorVerificado: boolean } } = {},
  ) =>
    crearContextoApi({
      ruta: "/api/auth/mfa/baja",
      formulario,
      locals: {
        user: opciones.user ?? { ...SESION_ADMIN, rol: "operadora" },
        mfa: opciones.mfa ?? { aal: "aal2", factorVerificado: true },
        supabase: clienteAuth,
      },
    });

  it("envía a /login/mfa si el segundo factor sigue pendiente", async () => {
    const respuesta = await bajaPost(contexto({ factorId: FACTOR }, { mfa: { aal: "aal1", factorVerificado: true } }).context);
    expect(respuesta.headers.get("Location")).toBe("/login/mfa");
    expect(clienteAuth.auth.mfa.unenroll).not.toHaveBeenCalled();
  });

  it("no deja a un administrador sin ningún factor verificado", async () => {
    clienteAuth.auth.mfa.listFactors.mockResolvedValueOnce(factores(FACTOR));
    const respuesta = await bajaPost(contexto({ factorId: FACTOR }, { user: SESION_ADMIN }).context);

    expect(respuesta.headers.get("Location")).toBe("/cuenta/mfa?error=ultimo_factor_admin");
    expect(clienteAuth.auth.mfa.unenroll).not.toHaveBeenCalled();
  });

  it("no quita un factor que no pertenece a la cuenta", async () => {
    const respuesta = await bajaPost(contexto({ factorId: "55555555-5555-4555-8555-555555555555" }).context);
    expect(respuesta.headers.get("Location")).toBe("/cuenta/mfa?error=factor_no_encontrado");
    expect(clienteAuth.auth.mfa.unenroll).not.toHaveBeenCalled();
  });

  it("quita el factor, refresca la sesión para bajar el nivel y audita la baja", async () => {
    const respuesta = await bajaPost(contexto({ factorId: SEGUNDO }).context);

    expect(clienteAuth.auth.mfa.unenroll).toHaveBeenCalledWith({ factorId: SEGUNDO });
    expect(clienteAuth.auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "mfa_baja", resultado: "exito", usuarioId: ADMIN }),
    );
    expect(respuesta.headers.get("Location")).toBe("/cuenta/mfa?estado=quitada");
  });

  it("redirige con servicio_no_disponible si Auth falla de forma inesperada", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    clienteAuth.auth.mfa.listFactors.mockRejectedValueOnce(new Error("timeout"));
    const respuesta = await bajaPost(contexto({ factorId: SEGUNDO }).context);

    expect(respuesta.headers.get("Location")).toBe("/cuenta/mfa?error=servicio_no_disponible");
    consola.mockRestore();
  });
});
