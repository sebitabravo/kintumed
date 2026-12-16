import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./clave";

const ORIGEN = "http://localhost:4321";
const USUARIO = { id: "00000000-0000-4000-8000-00000000000b", email: "operadora.sintetica@kintumed.test", rol: "operadora" };
const ACTUAL = "clave-actual-vieja-1";
const NUEVA = "clave-nueva-segura-2026";

const puertoMock = {
  reservarIntento: vi.fn(),
  confirmarIntento: vi.fn(),
  verificarClaveActual: vi.fn(),
  fijarClavePropia: vi.fn(),
  registrarAuditoria: vi.fn(),
};

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/cambio-clave", () => ({ crearPuertoCambioClave: vi.fn(() => puertoMock) }));

const contexto = (
  campos: Record<string, string>,
  opciones: { usuario?: unknown; origen?: string; cabeceraLargo?: string; signOut?: ReturnType<typeof vi.fn> } = {},
): APIContext => {
  const direccion = new URL("/api/cuenta/clave", ORIGEN);
  const cabeceras: Record<string, string> = { Origin: opciones.origen ?? ORIGEN };
  if (opciones.cabeceraLargo) cabeceras["Content-Length"] = opciones.cabeceraLargo;
  return {
    url: direccion,
    request: new Request(direccion, {
      method: "POST",
      headers: cabeceras,
      body: new URLSearchParams(campos),
    }),
    cookies: { delete: vi.fn() },
    locals: {
      user: opciones.usuario === undefined ? USUARIO : opciones.usuario,
      supabase: { auth: { signOut: opciones.signOut ?? vi.fn().mockResolvedValue({ error: null }) } },
    },
  } as unknown as APIContext;
};

const FORMULARIO = { claveActual: ACTUAL, claveNueva: NUEVA, confirmacion: NUEVA };
const ubicacion = (res: Response) => res.headers.get("Location") ?? "";
const avisoDe = (res: Response) => new URL(ubicacion(res), ORIGEN).searchParams.get("aviso");

describe("POST /api/cuenta/clave", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    puertoMock.reservarIntento.mockResolvedValue(true);
    puertoMock.confirmarIntento.mockResolvedValue(undefined);
    puertoMock.verificarClaveActual.mockResolvedValue(true);
    puertoMock.fijarClavePropia.mockResolvedValue({ ok: true });
    puertoMock.registrarAuditoria.mockResolvedValue(undefined);
  });

  it("responde 403 si el origen no coincide con el host", async () => {
    const res = await POST(contexto(FORMULARIO, { origen: "https://sitio-ajeno.test" }));

    expect(res.status).toBe(403);
    expect(puertoMock.verificarClaveActual).not.toHaveBeenCalled();
  });

  it("redirige a login si no hay sesión", async () => {
    const res = await POST(contexto(FORMULARIO, { usuario: null }));

    expect(res.status).toBe(303);
    expect(ubicacion(res)).toBe("/login");
  });

  it("cambia la clave, revoca todas las sesiones y redirige a login", async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const ctx = contexto(FORMULARIO, { signOut });
    const res = await POST(ctx);

    expect(res.status).toBe(303);
    expect(ubicacion(res)).toBe("/login");
    expect(puertoMock.verificarClaveActual).toHaveBeenCalledWith(USUARIO.email, ACTUAL);
    expect(puertoMock.fijarClavePropia).toHaveBeenCalledWith(USUARIO.id, NUEVA);
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(ctx.cookies.delete).toHaveBeenCalledWith("kintumed_recuperacion", { path: "/" });
  });

  it("respalda con cierre local e informa aviso si falla la revocación global", async () => {
    const signOut = vi
      .fn()
      .mockResolvedValueOnce({ error: { message: "fallo global" } })
      .mockResolvedValueOnce({ error: null });
    const ctx = contexto(FORMULARIO, { signOut });
    const res = await POST(ctx);

    expect(res.status).toBe(303);
    expect(ubicacion(res)).toBe("/login?aviso=sesiones_no_revocadas");
    expect(signOut).toHaveBeenNthCalledWith(1, { scope: "global" });
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: "local" });
  });

  it("muestra clave_actual_incorrecta sin fijar la nueva", async () => {
    puertoMock.verificarClaveActual.mockResolvedValue(false);

    const res = await POST(contexto(FORMULARIO));

    expect(avisoDe(res)).toBe("clave_actual_incorrecta");
    expect(puertoMock.fijarClavePropia).not.toHaveBeenCalled();
  });

  it("valida la confirmación y la longitud antes de llamar a Auth", async () => {
    expect(avisoDe(await POST(contexto({ ...FORMULARIO, confirmacion: "otra-clave-segura-2026" })))).toBe(
      "confirmacion_distinta",
    );
    expect(avisoDe(await POST(contexto({ ...FORMULARIO, claveNueva: "corta", confirmacion: "corta" })))).toBe(
      "clave_corta",
    );
    expect(puertoMock.verificarClaveActual).not.toHaveBeenCalled();
  });

  it("rechaza campos ajenos al formulario", async () => {
    const res = await POST(contexto({ ...FORMULARIO, rol: "admin" }));

    expect(avisoDe(res)).toBe("datos_invalidos");
    expect(puertoMock.fijarClavePropia).not.toHaveBeenCalled();
  });

  it("rechaza un cuerpo por encima del tope sin leerlo entero", async () => {
    const res = await POST(contexto(FORMULARIO, { cabeceraLargo: String(10 * 1024 * 1024) }));

    expect(avisoDe(res)).toBe("cuerpo_demasiado_grande");
    expect(puertoMock.verificarClaveActual).not.toHaveBeenCalled();
  });

  it("nunca devuelve una contraseña en la ubicación de la redirección", async () => {
    puertoMock.fijarClavePropia.mockResolvedValue({ ok: false, codigo: "clave_debil" });

    const res = await POST(contexto(FORMULARIO));

    expect(avisoDe(res)).toBe("clave_debil");
    expect(ubicacion(res)).not.toContain(ACTUAL);
    expect(ubicacion(res)).not.toContain(NUEVA);
  });

  it("responde error_interno y no informa cambio si Auth falla", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    puertoMock.fijarClavePropia.mockRejectedValue(new Error("auth caído"));

    const res = await POST(contexto(FORMULARIO));

    expect(avisoDe(res)).toBe("error_interno");
    expect(ubicacion(res)).not.toBe("/login");
    consola.mockRestore();
  });

  it("responde error_interno si la sesión no trae correo", async () => {
    const res = await POST(contexto(FORMULARIO, { usuario: { ...USUARIO, email: null } }));

    expect(avisoDe(res)).toBe("error_interno");
    expect(puertoMock.verificarClaveActual).not.toHaveBeenCalled();
  });

  it("con la cuenta bloqueada muestra clave_bloqueada sin verificar la clave actual", async () => {
    puertoMock.reservarIntento.mockResolvedValue(false);

    const res = await POST(contexto(FORMULARIO));

    expect(ubicacion(res)).toBe("/cuenta/clave?aviso=clave_bloqueada");
    expect(puertoMock.verificarClaveActual).not.toHaveBeenCalled();
  });
});
