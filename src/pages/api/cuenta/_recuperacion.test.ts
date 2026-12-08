import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COOKIE_RECUPERACION,
  crearSelloRecuperacion,
} from "@/lib/supabase/sello-recuperacion";
import { POST } from "./recuperacion";

const mocks = vi.hoisted(() => ({
  getUserById: vi.fn(),
  updateUserById: vi.fn(),
  registrarAcceso: vi.fn(),
  direccionCliente: vi.fn(() => "127.0.0.1"),
}));

vi.mock("@/lib/supabase/admin", () => ({
  crearClienteAdmin: () => ({ auth: { admin: {
    getUserById: mocks.getUserById,
    updateUserById: mocks.updateUserById,
  } } }),
}));
vi.mock("@/lib/supabase/auditoria", () => ({
  registrarAcceso: mocks.registrarAcceso,
  direccionCliente: mocks.direccionCliente,
}));

const ORIGEN = "http://localhost:4321";
const CLAVE_SERVICIO = "clave-de-prueba-suficientemente-larga";
const USUARIO = { id: "00000000-0000-4000-8000-00000000000b", rol: "operadora" };
const CLAVE_NUEVA = "nueva-clave-segura-2026";

const crearContexto = (
  campos: Record<string, string>,
  opciones: { origen?: string; usuario?: unknown; sello?: string } = {},
): APIContext => {
  const url = new URL("/api/cuenta/recuperacion", ORIGEN);
  const formulario = new URLSearchParams(campos);
  return {
    url,
    request: new Request(url, {
      method: "POST",
      headers: { Origin: opciones.origen ?? ORIGEN },
      body: formulario,
    }),
    cookies: {
      get: (nombre: string) => nombre === COOKIE_RECUPERACION && opciones.sello
        ? { value: opciones.sello }
        : undefined,
      delete: vi.fn(),
    },
    locals: {
      user: opciones.usuario === undefined ? USUARIO : opciones.usuario,
      supabase: { auth: {
        updateUser: vi.fn().mockResolvedValue({ data: {}, error: null }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
      } },
    },
  } as unknown as APIContext;
};

const ubicacion = (respuesta: Response) => respuesta.headers.get("Location");

describe("POST /api/cuenta/recuperacion", () => {
  afterEach(() => vi.unstubAllEnvs());

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", CLAVE_SERVICIO);
    mocks.getUserById.mockResolvedValue({
      data: { user: { id: USUARIO.id, app_metadata: { role: "operadora", debe_cambiar_clave: true } } },
      error: null,
    });
    mocks.updateUserById.mockResolvedValue({ data: {}, error: null });
    mocks.registrarAcceso.mockResolvedValue(undefined);
  });

  const sello = () => crearSelloRecuperacion(USUARIO.id, Date.now() + 15 * 60_000, CLAVE_SERVICIO);
  const formulario = { claveNueva: CLAVE_NUEVA, confirmacion: CLAVE_NUEVA };

  it("cambia la clave, quita la marca temporal, audita y cierra todas las sesiones", async () => {
    const context = crearContexto(formulario, { sello: sello() });

    const respuesta = await POST(context);

    expect((context.locals.supabase as App.Locals["supabase"]).auth.updateUser)
      .toHaveBeenCalledWith({ password: CLAVE_NUEVA });
    expect(mocks.updateUserById).toHaveBeenCalledWith(USUARIO.id, {
      app_metadata: { role: "operadora", debe_cambiar_clave: false },
    });
    expect(mocks.registrarAcceso).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      usuarioId: USUARIO.id,
      accion: "usuario_clave_restablecida",
      resultado: "exito",
    }));
    expect((context.locals.supabase as App.Locals["supabase"]).auth.signOut)
      .toHaveBeenCalledWith({ scope: "global" });
    expect(context.cookies.delete).toHaveBeenCalledWith(COOKIE_RECUPERACION, { path: "/" });
    expect(respuesta.status).toBe(303);
    expect(ubicacion(respuesta)).toBe("/login?aviso=clave_restablecida");
  });

  it("requiere una sesión y un sello firmado de la misma cuenta", async () => {
    const sinSesion = await POST(crearContexto(formulario, { usuario: null, sello: sello() }));
    const sinSello = await POST(crearContexto(formulario));
    const otraCuenta = crearSelloRecuperacion(
      "00000000-0000-4000-8000-00000000000c",
      Date.now() + 60_000,
      CLAVE_SERVICIO,
    );
    const selloAjeno = await POST(crearContexto(formulario, { sello: otraCuenta }));

    expect(sinSesion.status).toBe(401);
    expect(sinSello.status).toBe(403);
    expect(selloAjeno.status).toBe(403);
    expect(mocks.getUserById).not.toHaveBeenCalled();
  });

  it("rechaza un origen externo, contraseñas distintas y campos inesperados", async () => {
    const origen = await POST(crearContexto(formulario, { origen: "https://sitio-ajeno.test", sello: sello() }));
    const distinta = await POST(
      crearContexto(
        { ...formulario, confirmacion: "otra-clave-segura-2026" },
        { sello: sello() },
      ),
    );
    const extra = await POST(crearContexto({ ...formulario, rol: "admin" }, { sello: sello() }));

    expect(origen.status).toBe(403);
    expect(ubicacion(distinta)).toBe("/cuenta/clave?aviso=confirmacion_distinta");
    expect(ubicacion(extra)).toBe("/cuenta/clave?aviso=datos_invalidos");
    expect(mocks.getUserById).not.toHaveBeenCalled();
  });

  it.each(["metadatos", "auditoría"])("revoca la recuperación e informa si falla %s", async (paso) => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    if (paso === "metadatos") mocks.updateUserById.mockResolvedValueOnce({ error: { code: "auth_unavailable" } });
    else mocks.registrarAcceso.mockRejectedValueOnce(new Error("auditoria_no_disponible"));
    const context = crearContexto(formulario, { sello: sello() });

    const respuesta = await POST(context);

    expect(ubicacion(respuesta)).toBe("/recuperar-clave?aviso=cambio_actualizado_incompleto");
    expect((context.locals.supabase as App.Locals["supabase"]).auth.signOut)
      .toHaveBeenCalledWith({ scope: "global" });
    expect(context.cookies.delete).toHaveBeenCalledWith(COOKIE_RECUPERACION, { path: "/" });
    consola.mockRestore();
  });

  it("no declara éxito si Auth no confirma el cierre global de sesiones", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const context = crearContexto(formulario, { sello: sello() });
    const signOut = (context.locals.supabase as App.Locals["supabase"]).auth.signOut;
    vi.mocked(signOut)
      .mockResolvedValueOnce({ error: { code: "auth_unavailable" } } as never)
      .mockResolvedValueOnce({ error: null } as never);

    const respuesta = await POST(context);

    expect(ubicacion(respuesta)).toBe("/recuperar-clave?aviso=sesiones_no_revocadas");
    expect(signOut).toHaveBeenNthCalledWith(1, { scope: "global" });
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: "local" });
    expect(context.cookies.delete).toHaveBeenCalledWith(COOKIE_RECUPERACION, { path: "/" });
    consola.mockRestore();
  });

  it("rechaza con 403 si la cuenta tiene MFA pendiente (aal1) y redirige a /login/mfa si GoTrue responde insufficient_aal", async () => {
    const ctxPendiente = crearContexto(formulario, { sello: sello() });
    (ctxPendiente.locals as App.Locals).mfa = { aal: "aal1", factorVerificado: true };
    const rechazada = await POST(ctxPendiente);
    expect(rechazada.status).toBe(403);

    const ctxInsuficiente = crearContexto(formulario, { sello: sello() });
    vi.mocked((ctxInsuficiente.locals.supabase as App.Locals["supabase"]).auth.updateUser)
      .mockResolvedValueOnce({ data: { user: null }, error: { code: "insufficient_aal" } } as never);
    const insuf = await POST(ctxInsuficiente);
    expect(insuf.status).toBe(303);
    expect(ubicacion(insuf)).toBe("/login/mfa");
  });
});
