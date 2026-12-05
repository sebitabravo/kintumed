import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearContextoApi } from "../../tests/support/contexto-api";
import { POST as loginPost } from "./api/auth/login";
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

const usuario = (factores: unknown[]) => ({
  id: ADMIN,
  app_metadata: { role: "admin" },
  user_metadata: {},
  aud: "authenticated",
  created_at: new Date().toISOString(),
  email: "admin@kintumed.local",
  factors: factores,
});

describe("POST /api/auth/login con segundo factor", () => {
  let signInWithPassword: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv("AUDIT_HMAC_KEY", CLAVE_HMAC);
    auditoria.registrarAcceso.mockReset().mockResolvedValue(undefined);
    bloqueo.reservarIntentoLogin.mockReset().mockResolvedValue(true);
    bloqueo.confirmarExitoLogin.mockReset().mockResolvedValue(undefined);
    signInWithPassword = vi.fn();
  });

  const contexto = (formulario: Record<string, string>) =>
    crearContextoApi({
      ruta: "/api/auth/login",
      formulario,
      locals: { supabase: { auth: { signInWithPassword, signOut: vi.fn() } }, user: null },
    });

  it("envía a la pantalla del código cuando el usuario tiene un factor verificado", async () => {
    signInWithPassword.mockResolvedValueOnce({
      data: { user: usuario([{ id: FACTOR, status: "verified" }]) },
      error: null,
    });
    const { context, redirect } = contexto({ email: "admin@kintumed.local", password: "<clave>" });

    const respuesta = await loginPost(context);

    expect(respuesta.headers.get("Location")).toBe("/login/mfa");
    expect(redirect).toHaveBeenCalledWith("/login/mfa");
    expect(bloqueo.confirmarExitoLogin).toHaveBeenCalledTimes(1);
  });

  it("conserva la auditoría del acceso por contraseña al pedir el segundo factor", async () => {
    signInWithPassword.mockResolvedValueOnce({
      data: { user: usuario([{ id: FACTOR, status: "verified" }]) },
      error: null,
    });
    await loginPost(contexto({ email: "admin@kintumed.local", password: "<clave>" }).context);

    expect(auditoria.registrarAcceso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accion: "login", resultado: "exito", usuarioId: ADMIN }),
    );
  });

  it("indica /login/mfa en la respuesta JSON cuando falta el segundo factor", async () => {
    signInWithPassword.mockResolvedValueOnce({
      data: { user: usuario([{ id: FACTOR, status: "verified" }]) },
      error: null,
    });
    const { context } = crearContextoApi({
      ruta: "/api/auth/login",
      json: { email: "admin@kintumed.local", password: "<clave>" },
      locals: { supabase: { auth: { signInWithPassword, signOut: vi.fn() } }, user: null },
    });
    const respuesta = await loginPost(context);

    expect(await respuesta.json()).toEqual({ ok: true, redirectUrl: "/login/mfa" });
  });

  it("no pide el segundo factor a una cuenta sin factor verificado", async () => {
    signInWithPassword.mockResolvedValueOnce({
      data: { user: usuario([{ id: FACTOR, status: "unverified" }]) },
      error: null,
    });
    const respuesta = await loginPost(contexto({ email: "admin@kintumed.local", password: "<clave>" }).context);

    expect(respuesta.headers.get("Location")).toBe("/admin");
  });
});
