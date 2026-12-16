import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SesionUsuario } from "@/lib/auth";

const puerto = vi.hoisted(() => ({
  leerUsuario: vi.fn(),
  crearCuentaAuth: vi.fn(),
  eliminarCuentaAuth: vi.fn(),
  fijarClaveTemporal: vi.fn(),
  registrarOperacion: vi.fn(),
  registrarUsuario: vi.fn(),
  cambiarUsuario: vi.fn(),
  revocarSesiones: vi.fn(),
  registrarRechazo: vi.fn(),
  listarUsuarios: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/admin-usuarios", () => ({ crearPuertoAdminUsuarios: vi.fn(() => puerto) }));
vi.mock("@/lib/clave/temporal", () => ({ generarClaveTemporal: vi.fn(() => CLAVE) }));

import NuevaCuenta from "./usuarios/nueva.astro";
import RestablecerClave from "./usuarios/[id]/restablecer-clave.astro";

const CLAVE = "Clave-Temporal-0001";
const ORIGEN = "http://localhost:4321";
const ADMIN_ID = "00000000-0000-4000-8000-00000000000a";
const ADMIN = {
  id: ADMIN_ID,
  email: "admin@kintumed.test",
  rol: "admin",
  user: { id: ADMIN_ID, app_metadata: { role: "admin" } },
} as unknown as SesionUsuario;

const LOCALS_ADMIN_AAL2 = {
  user: ADMIN,
  mfa: { aal: "aal2", factorVerificado: true },
} as unknown as App.Locals;
const OBJETIVO = "00000000-0000-4000-8000-00000000000b";

const post = (ruta: string, campos: Record<string, string>, origen = ORIGEN) =>
  new Request(`${ORIGEN}${ruta}`, {
    method: "POST",
    headers: { Origin: origen },
    body: new URLSearchParams(campos),
  });

describe("páginas de clave temporal del administrador", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    puerto.leerUsuario.mockImplementation(async (id: string) => ({ id, rol: id === ADMIN.id ? "admin" : "operadora", activo: true }));
    puerto.crearCuentaAuth.mockResolvedValue({ id: "00000000-0000-4000-8000-0000000000c1" });
    puerto.fijarClaveTemporal.mockResolvedValue({ ok: true });
    puerto.registrarOperacion.mockResolvedValue(undefined);
    puerto.registrarUsuario.mockResolvedValue({ ok: true });
    puerto.revocarSesiones.mockResolvedValue({ ok: true });
    puerto.registrarRechazo.mockResolvedValue(undefined);
  });

  describe("/admin/usuarios/nueva", () => {
    const ALTA = { correo: "nueva.sintetica@kintumed.test", rol: "operadora", nombreVisible: "Nueva sintética" };

    it("rechaza POST sin MFA AAL2 con 403 en alta y restablecimiento", async () => {
      const resAltaSinMfa = await container.renderToResponse(NuevaCuenta, {
        request: new Request(`${ORIGEN}/admin/usuarios/nueva`, {
          method: "POST",
          headers: { origin: ORIGEN },
        }),
        locals: { user: ADMIN } as unknown as App.Locals,
      });
      expect(resAltaSinMfa.status).toBe(403);

      const resAltaAal1 = await container.renderToResponse(NuevaCuenta, {
        request: new Request(`${ORIGEN}/admin/usuarios/nueva`, {
          method: "POST",
          headers: { origin: ORIGEN },
        }),
        locals: {
          user: ADMIN,
          mfa: { aal: "aal1", factorVerificado: false },
        } as unknown as App.Locals,
      });
      expect(resAltaAal1.status).toBe(403);

      const resResetAal1 = await container.renderToResponse(RestablecerClave, {
        request: new Request(`${ORIGEN}/admin/usuarios/00000000-0000-4000-8000-000000000099/restablecer-clave`, {
          method: "POST",
          headers: { origin: ORIGEN },
        }),
        params: { id: "00000000-0000-4000-8000-000000000099" },
        locals: {
          user: ADMIN,
          mfa: { aal: "aal1", factorVerificado: false },
        } as unknown as App.Locals,
      });
      expect(resResetAal1.status).toBe(403);
    });

    it("un GET vuelve al listado sin tocar Auth", async () => {
      const res = await container.renderToResponse(NuevaCuenta, {
        request: new Request(`${ORIGEN}/admin/usuarios/nueva`),
        locals: LOCALS_ADMIN_AAL2,
      });

      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/admin/usuarios");
      expect(puerto.crearCuentaAuth).not.toHaveBeenCalled();
    });

    it("el POST muestra la clave temporal en la respuesta, una vez, sin URL ni aviso con la clave", async () => {
      const res = await container.renderToResponse(NuevaCuenta, {
        request: post("/admin/usuarios/nueva", ALTA),
        locals: LOCALS_ADMIN_AAL2,
      });
      const html = await res.text();

      expect(res.status).toBe(200);
      expect(res.headers.get("Location")).toBeNull();
      expect(html).toContain(CLAVE);
      expect(html.split(CLAVE).length - 1).toBe(1);
      expect(puerto.crearCuentaAuth).toHaveBeenCalledWith(ALTA.correo, CLAVE);
    });

    it("redirige con aviso, sin clave, si el formulario trae una contraseña elegida por el administrador", async () => {
      const res = await container.renderToResponse(NuevaCuenta, {
        request: post("/admin/usuarios/nueva", { ...ALTA, contrasenaInicial: "clave-elegida-admin" }),
        locals: LOCALS_ADMIN_AAL2,
      });

      expect(res.status).toBe(303);
      expect(res.headers.get("Location")).toBe("/admin/usuarios?aviso=datos_invalidos");
      expect(puerto.crearCuentaAuth).not.toHaveBeenCalled();
    });

    it("responde 403 ante un origen ajeno", async () => {
      const res = await container.renderToResponse(NuevaCuenta, {
        request: post("/admin/usuarios/nueva", ALTA, "https://sitio-ajeno.test"),
        locals: LOCALS_ADMIN_AAL2,
      });

      expect(res.status).toBe(403);
      expect(puerto.crearCuentaAuth).not.toHaveBeenCalled();
    });
  });

  describe("/admin/usuarios/[id]/restablecer-clave", () => {
    it("un GET vuelve al listado", async () => {
      const res = await container.renderToResponse(RestablecerClave, {
        request: new Request(`${ORIGEN}/admin/usuarios/${OBJETIVO}/restablecer-clave`),
        params: { id: OBJETIVO },
        locals: LOCALS_ADMIN_AAL2,
      });

      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/admin/usuarios");
    });

    it("el POST confirmado muestra la clave temporal una vez y revoca sesiones", async () => {
      const res = await container.renderToResponse(RestablecerClave, {
        request: post(`/admin/usuarios/${OBJETIVO}/restablecer-clave`, { confirmar: "restablecer" }),
        params: { id: OBJETIVO },
        locals: LOCALS_ADMIN_AAL2,
      });
      const html = await res.text();

      expect(res.status).toBe(200);
      expect(html.split(CLAVE).length - 1).toBe(1);
      expect(puerto.revocarSesiones).toHaveBeenCalledWith(ADMIN.id, OBJETIVO);
    });

    it("sin confirmación redirige con aviso y no toca la cuenta", async () => {
      const res = await container.renderToResponse(RestablecerClave, {
        request: post(`/admin/usuarios/${OBJETIVO}/restablecer-clave`, {}),
        params: { id: OBJETIVO },
        locals: LOCALS_ADMIN_AAL2,
      });

      expect(res.headers.get("Location")).toBe("/admin/usuarios?aviso=confirmacion_requerida");
      expect(puerto.fijarClaveTemporal).not.toHaveBeenCalled();
    });
  });
});
