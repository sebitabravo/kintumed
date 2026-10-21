import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as crearPost } from "./api/admin/usuarios/index";
import { POST as cambiarPost } from "./api/admin/usuarios/[id]/cambiar";
import { POST as revocarPost } from "./api/admin/usuarios/[id]/revocar";

const ORIGEN = "http://localhost:4321";
const ADMIN = { id: "00000000-0000-4000-8000-00000000000a", rol: "admin", email: "admin@kintumed.test" };
const OPERADORA_ID = "00000000-0000-4000-8000-00000000000b";

const puertoMock = {
  leerUsuario: vi.fn(),
  crearCuentaAuth: vi.fn(),
  eliminarCuentaAuth: vi.fn(),
  registrarUsuario: vi.fn(),
  cambiarUsuario: vi.fn(),
  revocarSesiones: vi.fn(),
  registrarRechazo: vi.fn(),
  listarUsuarios: vi.fn(),
};

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/admin-usuarios", () => ({ crearPuertoAdminUsuarios: vi.fn(() => puertoMock) }));

const contexto = (
  url: string,
  campos: Record<string, string>,
  opciones: { usuario?: unknown; origen?: string } = {},
): APIContext => {
  const direccion = new URL(url, ORIGEN);
  return {
    url: direccion,
    params: { id: OPERADORA_ID },
    request: new Request(direccion, {
      method: "POST",
      headers: { Origin: opciones.origen ?? ORIGEN },
      body: new URLSearchParams(campos),
    }),
    locals: { user: opciones.usuario === undefined ? ADMIN : opciones.usuario },
    redirect: vi.fn(),
  } as unknown as APIContext;
};

const avisoDe = (res: Response): string | null => new URL(res.headers.get("Location") ?? "", ORIGEN).searchParams.get("aviso");

describe("administración de cuentas por formulario", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    puertoMock.leerUsuario.mockImplementation(async (id: string) =>
      id === ADMIN.id ? { id, rol: "admin", activo: true } : { id, rol: "operadora", activo: true },
    );
    puertoMock.crearCuentaAuth.mockResolvedValue({ id: "00000000-0000-4000-8000-0000000000c1" });
    puertoMock.registrarUsuario.mockResolvedValue({ ok: true });
    puertoMock.cambiarUsuario.mockResolvedValue({ ok: true });
    puertoMock.revocarSesiones.mockResolvedValue({ ok: true });
    puertoMock.registrarRechazo.mockResolvedValue(undefined);
  });

  describe("POST /api/admin/usuarios", () => {
    const CUENTA = {
      correo: "nueva.sintetica@kintumed.test",
      contrasenaInicial: "clave-inicial-123",
      rol: "operadora",
      nombreVisible: "Nueva sintética",
    };

    it("redirige a /admin/usuarios con aviso cuenta_creada", async () => {
      const res = await crearPost(contexto("/api/admin/usuarios", CUENTA));

      expect(res.status).toBe(303);
      expect(new URL(res.headers.get("Location") ?? "", ORIGEN).pathname).toBe("/admin/usuarios");
      expect(avisoDe(res)).toBe("cuenta_creada");
    });

    it("responde 403 si el origen no coincide con el host", async () => {
      const res = await crearPost(contexto("/api/admin/usuarios", CUENTA, { origen: "https://sitio-ajeno.test" }));

      expect(res.status).toBe(403);
      expect(puertoMock.crearCuentaAuth).not.toHaveBeenCalled();
    });

    it("redirige a login si no hay sesión", async () => {
      const res = await crearPost(contexto("/api/admin/usuarios", CUENTA, { usuario: null }));

      expect(res.status).toBe(303);
      expect(res.headers.get("Location")).toBe("/login");
    });

    it("redirige con aviso datos_invalidos si la contraseña inicial es corta", async () => {
      const res = await crearPost(contexto("/api/admin/usuarios", { ...CUENTA, contrasenaInicial: "corta" }));

      expect(avisoDe(res)).toBe("datos_invalidos");
      expect(puertoMock.crearCuentaAuth).not.toHaveBeenCalled();
    });

    it("redirige con aviso correo_duplicado sin registrar usuario", async () => {
      puertoMock.crearCuentaAuth.mockResolvedValue({ error: "correo_duplicado" });

      const res = await crearPost(contexto("/api/admin/usuarios", CUENTA));

      expect(avisoDe(res)).toBe("correo_duplicado");
      expect(puertoMock.registrarUsuario).not.toHaveBeenCalled();
    });

    it("redirige con aviso rol_no_autorizado si el actor no es admin", async () => {
      puertoMock.leerUsuario.mockResolvedValue({ id: ADMIN.id, rol: "operadora", activo: true });

      const res = await crearPost(contexto("/api/admin/usuarios", CUENTA));

      expect(avisoDe(res)).toBe("rol_no_autorizado");
      expect(puertoMock.crearCuentaAuth).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/admin/usuarios/[id]/cambiar", () => {
    it("cambia el rol y redirige con aviso cambio_guardado", async () => {
      const res = await cambiarPost(contexto(`/api/admin/usuarios/${OPERADORA_ID}/cambiar`, { rol: "jefatura", activo: "" }));

      expect(avisoDe(res)).toBe("cambio_guardado");
      expect(puertoMock.cambiarUsuario).toHaveBeenCalledWith(ADMIN.id, OPERADORA_ID, { rol: "jefatura" });
    });

    it("desactiva la cuenta cuando activo llega como false", async () => {
      await cambiarPost(contexto(`/api/admin/usuarios/${OPERADORA_ID}/cambiar`, { rol: "", activo: "false" }));

      expect(puertoMock.cambiarUsuario).toHaveBeenCalledWith(ADMIN.id, OPERADORA_ID, { activo: false });
    });

    it("redirige con aviso sin_cambios si el formulario llega vacío", async () => {
      const res = await cambiarPost(contexto(`/api/admin/usuarios/${OPERADORA_ID}/cambiar`, { rol: "", activo: "" }));

      expect(avisoDe(res)).toBe("sin_cambios");
      expect(puertoMock.cambiarUsuario).not.toHaveBeenCalled();
    });

    it("redirige con aviso datos_invalidos si activo llega con un valor ajeno", async () => {
      const res = await cambiarPost(contexto(`/api/admin/usuarios/${OPERADORA_ID}/cambiar`, { rol: "", activo: "quizas" }));

      expect(avisoDe(res)).toBe("datos_invalidos");
      expect(puertoMock.cambiarUsuario).not.toHaveBeenCalled();
    });

    it("muestra el código ultimo_admin_activo que devuelve el servicio", async () => {
      puertoMock.cambiarUsuario.mockResolvedValue({ ok: false, codigo: "ultimo_admin_activo" });

      const res = await cambiarPost(contexto(`/api/admin/usuarios/${OPERADORA_ID}/cambiar`, { rol: "operadora", activo: "" }));

      expect(avisoDe(res)).toBe("ultimo_admin_activo");
    });
  });

  describe("POST /api/admin/usuarios/[id]/revocar", () => {
    it("revoca sesiones y redirige con aviso sesiones_revocadas", async () => {
      const res = await revocarPost(contexto(`/api/admin/usuarios/${OPERADORA_ID}/revocar`, {}));

      expect(avisoDe(res)).toBe("sesiones_revocadas");
      expect(puertoMock.revocarSesiones).toHaveBeenCalledWith(ADMIN.id, OPERADORA_ID);
    });
  });
});
