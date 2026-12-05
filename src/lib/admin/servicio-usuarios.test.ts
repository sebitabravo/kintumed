import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/db/enums";
import {
  cambiarCuenta,
  crearCuenta,
  listarCuentas,
  restablecerClaveCuenta,
  revocarSesionesCuenta,
  type FilaUsuario,
  type PuertoAdminUsuarios,
} from "./servicio-usuarios";

const ADMIN_ID = "00000000-0000-4000-8000-00000000000a";
const OPERADORA_ID = "00000000-0000-4000-8000-00000000000b";
const NUEVA_ID = "00000000-0000-4000-8000-0000000000c1";
const CLAVE_FIJA = "Clave-Temporal-0001";
const generar = () => CLAVE_FIJA;
const CUENTA = {
  correo: "nueva.sintetica@kintumed.test",
  rol: "operadora" as UserRole,
  nombreVisible: "Nueva sintética",
};

const filas: Record<string, FilaUsuario> = {
  [ADMIN_ID]: { id: ADMIN_ID, rol: "admin", activo: true },
  [OPERADORA_ID]: { id: OPERADORA_ID, rol: "operadora", activo: true },
};

type Puerto = PuertoAdminUsuarios & Record<keyof PuertoAdminUsuarios, ReturnType<typeof vi.fn>>;

const crearPuerto = (sobrescribe: Partial<PuertoAdminUsuarios> = {}): Puerto => {
  const puerto = {
    leerUsuario: vi.fn(async (id: string) => filas[id] ?? null),
    crearCuentaAuth: vi.fn(async () => ({ id: NUEVA_ID })),
    eliminarCuentaAuth: vi.fn(async () => true),
    registrarUsuario: vi.fn(async () => ({ ok: true as const })),
    cambiarUsuario: vi.fn(async () => ({ ok: true as const })),
    fijarClaveTemporal: vi.fn(async () => ({ ok: true as const })),
    revocarSesiones: vi.fn(async () => ({ ok: true as const })),
    registrarOperacion: vi.fn(async () => undefined),
    registrarRechazo: vi.fn(async () => undefined),
    listarUsuarios: vi.fn(async () => ({ filas: [], total: 0, tamanoPagina: 50 })),
    ...sobrescribe,
  };
  return puerto as Puerto;
};

describe("crearCuenta", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("crea la cuenta Auth y registra el usuario con su rol", async () => {
    const puerto = crearPuerto();

    const res = await crearCuenta(puerto, ADMIN_ID, CUENTA, generar);

    expect(res).toEqual({ ok: true, valor: { id: NUEVA_ID, claveTemporal: CLAVE_FIJA } });
    expect(puerto.crearCuentaAuth).toHaveBeenCalledWith("nueva.sintetica@kintumed.test", CLAVE_FIJA);
    expect(puerto.registrarUsuario).toHaveBeenCalledWith(ADMIN_ID, {
      id: NUEVA_ID,
      rol: "operadora",
      nombreVisible: "Nueva sintética",
    });
  });

  it("nunca escribe la clave temporal en la auditoría", async () => {
    const puerto = crearPuerto({ registrarUsuario: vi.fn(async () => ({ ok: false as const, codigo: "rol_invalido" })) });

    await crearCuenta(puerto, ADMIN_ID, CUENTA, generar);

    expect(JSON.stringify(puerto.registrarRechazo.mock.calls)).not.toContain(CLAVE_FIJA);
    expect(JSON.stringify(puerto.registrarOperacion.mock.calls)).not.toContain(CLAVE_FIJA);
  });

  it("responde 409 correo_duplicado, audita el rechazo y no registra nada", async () => {
    const puerto = crearPuerto({ crearCuentaAuth: vi.fn(async () => ({ error: "correo_duplicado" as const })) });

    const res = await crearCuenta(puerto, ADMIN_ID, CUENTA, generar);

    expect(res).toEqual({ ok: false, estado: 409, codigo: "correo_duplicado" });
    expect(puerto.registrarUsuario).not.toHaveBeenCalled();
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "usuario_crear", "usuario:nueva");
  });

  it("borra la cuenta Auth y devuelve el código del puerto si el registro falla", async () => {
    const puerto = crearPuerto({
      registrarUsuario: vi.fn(async () => ({ ok: false as const, codigo: "rol_invalido" })),
    });

    const res = await crearCuenta(puerto, ADMIN_ID, CUENTA, generar);

    expect(res).toEqual({ ok: false, estado: 422, codigo: "rol_invalido" });
    expect(puerto.eliminarCuentaAuth).toHaveBeenCalledWith(NUEVA_ID);
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "usuario_crear", "usuario:nueva");
  });

  it("reporta limpieza_pendiente si además falla la compensación", async () => {
    const puerto = crearPuerto({
      registrarUsuario: vi.fn(async () => ({ ok: false as const, codigo: "error_interno" })),
      eliminarCuentaAuth: vi.fn(async () => false),
    });

    const res = await crearCuenta(puerto, ADMIN_ID, CUENTA, generar);

    expect(res).toEqual({ ok: false, estado: 500, codigo: "limpieza_pendiente" });
  });

  it("no crea nada si el actor no es admin vigente", async () => {
    const puerto = crearPuerto();

    const res = await crearCuenta(puerto, OPERADORA_ID, CUENTA, generar);

    expect(res).toEqual({ ok: false, estado: 403, codigo: "rol_no_autorizado" });
    expect(puerto.crearCuentaAuth).not.toHaveBeenCalled();
  });

  it("no crea nada si el admin está desactivado en BD aunque su JWT siga vigente", async () => {
    const puerto = crearPuerto({
      leerUsuario: vi.fn(async () => ({ id: ADMIN_ID, rol: "admin" as UserRole, activo: false })),
    });

    const res = await crearCuenta(puerto, ADMIN_ID, CUENTA, generar);

    expect(res).toEqual({ ok: false, estado: 403, codigo: "rol_no_autorizado" });
    expect(puerto.crearCuentaAuth).not.toHaveBeenCalled();
  });
});

describe("cambiarCuenta", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("delega el cambio al puerto, que lo aplica y audita en una transacción", async () => {
    const puerto = crearPuerto();

    const res = await cambiarCuenta(puerto, ADMIN_ID, OPERADORA_ID, { rol: "jefatura" });

    expect(res).toEqual({ ok: true, valor: undefined });
    expect(puerto.cambiarUsuario).toHaveBeenCalledWith(ADMIN_ID, OPERADORA_ID, { rol: "jefatura" });
    expect(puerto.registrarRechazo).not.toHaveBeenCalled();
  });

  it("mapea ultimo_admin_activo a 409 y audita el rechazo con la acción del cambio", async () => {
    const puerto = crearPuerto({
      cambiarUsuario: vi.fn(async () => ({ ok: false as const, codigo: "ultimo_admin_activo" })),
    });

    const res = await cambiarCuenta(puerto, ADMIN_ID, ADMIN_ID, { rol: "operadora" });

    expect(res).toEqual({ ok: false, estado: 409, codigo: "ultimo_admin_activo" });
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "usuario_rol", `usuario:${ADMIN_ID}`);
  });

  it("mapea autodesactivacion a 409", async () => {
    const puerto = crearPuerto({
      cambiarUsuario: vi.fn(async () => ({ ok: false as const, codigo: "autodesactivacion" })),
    });

    const res = await cambiarCuenta(puerto, ADMIN_ID, ADMIN_ID, { activo: false });

    expect(res).toEqual({ ok: false, estado: 409, codigo: "autodesactivacion" });
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "usuario_activo", `usuario:${ADMIN_ID}`);
  });

  it("mapea usuario_no_encontrado a 404", async () => {
    const puerto = crearPuerto({
      cambiarUsuario: vi.fn(async () => ({ ok: false as const, codigo: "usuario_no_encontrado" })),
    });

    const res = await cambiarCuenta(puerto, ADMIN_ID, OPERADORA_ID, { activo: false });

    expect(res).toEqual({ ok: false, estado: 404, codigo: "usuario_no_encontrado" });
  });

  it("responde 500 error_interno para un código no mapeado", async () => {
    const puerto = crearPuerto({
      cambiarUsuario: vi.fn(async () => ({ ok: false as const, codigo: "error_interno" })),
    });

    const res = await cambiarCuenta(puerto, ADMIN_ID, OPERADORA_ID, { activo: false });

    expect(res).toEqual({ ok: false, estado: 500, codigo: "error_interno" });
  });

  it("no cambia nada si el actor no es admin vigente", async () => {
    const puerto = crearPuerto();

    const res = await cambiarCuenta(puerto, OPERADORA_ID, ADMIN_ID, { activo: false });

    expect(res).toEqual({ ok: false, estado: 403, codigo: "rol_no_autorizado" });
    expect(puerto.cambiarUsuario).not.toHaveBeenCalled();
  });
});

describe("revocarSesionesCuenta", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("revoca las sesiones a través del puerto", async () => {
    const puerto = crearPuerto();

    const res = await revocarSesionesCuenta(puerto, ADMIN_ID, OPERADORA_ID);

    expect(res).toEqual({ ok: true, valor: undefined });
    expect(puerto.revocarSesiones).toHaveBeenCalledWith(ADMIN_ID, OPERADORA_ID);
  });

  it("audita el rechazo y responde 500 si la revocación falla", async () => {
    const puerto = crearPuerto({
      revocarSesiones: vi.fn(async () => ({ ok: false as const, codigo: "error_interno" })),
    });

    const res = await revocarSesionesCuenta(puerto, ADMIN_ID, OPERADORA_ID);

    expect(res).toEqual({ ok: false, estado: 500, codigo: "error_interno" });
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "sesiones_revocar", `usuario:${OPERADORA_ID}`);
  });

  it("responde 404 si la cuenta no existe", async () => {
    const puerto = crearPuerto({
      revocarSesiones: vi.fn(async () => ({ ok: false as const, codigo: "usuario_no_encontrado" })),
    });

    const res = await revocarSesionesCuenta(puerto, ADMIN_ID, "00000000-0000-4000-8000-0000000000ff");

    expect(res).toEqual({ ok: false, estado: 404, codigo: "usuario_no_encontrado" });
  });
});

describe("listarCuentas", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("devuelve la página solicitada a un admin vigente", async () => {
    const puerto = crearPuerto();

    const res = await listarCuentas(puerto, ADMIN_ID, 2);

    expect(res).toEqual({ ok: true, valor: { filas: [], total: 0, tamanoPagina: 50 } });
    expect(puerto.listarUsuarios).toHaveBeenCalledWith(2);
  });

  it("no lista nada a un actor sin rol admin", async () => {
    const puerto = crearPuerto();

    const res = await listarCuentas(puerto, OPERADORA_ID, 1);

    expect(res).toEqual({ ok: false, estado: 403, codigo: "rol_no_autorizado" });
    expect(puerto.listarUsuarios).not.toHaveBeenCalled();
  });
});

describe("auditoría de rechazos", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("audita también un fallo de Auth distinto de correo duplicado", async () => {
    const puerto = crearPuerto({ crearCuentaAuth: vi.fn(async () => ({ error: "fallo_auth" as const })) });

    const res = await crearCuenta(puerto, ADMIN_ID, CUENTA, generar);

    expect(res).toEqual({ ok: false, estado: 500, codigo: "error_interno" });
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "usuario_crear", "usuario:nueva");
  });

  it("mantiene el código de negocio aunque la auditoría del rechazo falle", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const puerto = crearPuerto({
      cambiarUsuario: vi.fn(async () => ({ ok: false as const, codigo: "ultimo_admin_activo" })),
      registrarRechazo: vi.fn(async () => {
        throw new Error("auditoría caída");
      }),
    });

    const res = await cambiarCuenta(puerto, ADMIN_ID, OPERADORA_ID, { activo: false });

    expect(res).toEqual({ ok: false, estado: 409, codigo: "ultimo_admin_activo" });
    expect(consola).toHaveBeenCalledWith("auditoria_rechazo_fallida", "usuario_activo", expect.any(Error));
  });
});

describe("restablecerClaveCuenta", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("fija una clave temporal, revoca sesiones y audita, en ese orden", async () => {
    const puerto = crearPuerto();

    const res = await restablecerClaveCuenta(puerto, ADMIN_ID, OPERADORA_ID, generar);

    expect(res).toEqual({ ok: true, valor: { claveTemporal: CLAVE_FIJA } });
    expect(puerto.fijarClaveTemporal).toHaveBeenCalledWith(OPERADORA_ID, CLAVE_FIJA);
    expect(puerto.revocarSesiones).toHaveBeenCalledWith(ADMIN_ID, OPERADORA_ID);
    expect(puerto.registrarOperacion).toHaveBeenCalledWith(ADMIN_ID, "usuario_clave_restablecida", `usuario:${OPERADORA_ID}`);
    const orden = [
      puerto.fijarClaveTemporal.mock.invocationCallOrder[0]!,
      puerto.revocarSesiones.mock.invocationCallOrder[0]!,
      puerto.registrarOperacion.mock.invocationCallOrder[0]!,
    ];
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
  });

  it("rechaza que un admin restablezca su propia clave (409 autorestablecimiento)", async () => {
    const puerto = crearPuerto();

    const res = await restablecerClaveCuenta(puerto, ADMIN_ID, ADMIN_ID, generar);

    expect(res).toEqual({ ok: false, estado: 409, codigo: "autorestablecimiento" });
    expect(puerto.fijarClaveTemporal).not.toHaveBeenCalled();
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "usuario_clave_restablecida", `usuario:${ADMIN_ID}`);
  });

  it("no toca nada si el actor no es admin vigente", async () => {
    const puerto = crearPuerto();

    const res = await restablecerClaveCuenta(puerto, OPERADORA_ID, ADMIN_ID, generar);

    expect(res).toEqual({ ok: false, estado: 403, codigo: "rol_no_autorizado" });
    expect(puerto.fijarClaveTemporal).not.toHaveBeenCalled();
    expect(puerto.revocarSesiones).not.toHaveBeenCalled();
  });

  it("responde 404 y no fija clave si la cuenta objetivo no existe", async () => {
    const puerto = crearPuerto();

    const res = await restablecerClaveCuenta(puerto, ADMIN_ID, NUEVA_ID, generar);

    expect(res).toEqual({ ok: false, estado: 404, codigo: "usuario_no_encontrado" });
    expect(puerto.fijarClaveTemporal).not.toHaveBeenCalled();
  });

  it("no revoca sesiones ni devuelve clave si fijar la clave falla", async () => {
    const puerto = crearPuerto({
      fijarClaveTemporal: vi.fn(async () => ({ ok: false as const, codigo: "error_interno" })),
    });

    const res = await restablecerClaveCuenta(puerto, ADMIN_ID, OPERADORA_ID, generar);

    expect(res).toEqual({ ok: false, estado: 500, codigo: "error_interno" });
    expect(puerto.revocarSesiones).not.toHaveBeenCalled();
    expect(puerto.registrarOperacion).not.toHaveBeenCalled();
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "usuario_clave_restablecida", `usuario:${OPERADORA_ID}`);
  });

  it("no devuelve la clave si la revocación de sesiones falla", async () => {
    const puerto = crearPuerto({
      revocarSesiones: vi.fn(async () => ({ ok: false as const, codigo: "error_interno" })),
    });

    const res = await restablecerClaveCuenta(puerto, ADMIN_ID, OPERADORA_ID, generar);

    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).not.toContain(CLAVE_FIJA);
    expect(puerto.registrarOperacion).not.toHaveBeenCalled();
  });

  it("propaga el error si la auditoría de éxito falla: la clave no llega a mostrarse", async () => {
    const puerto = crearPuerto({
      registrarOperacion: vi.fn(async () => {
        throw new Error("auditoria caída");
      }),
    });

    await expect(restablecerClaveCuenta(puerto, ADMIN_ID, OPERADORA_ID, generar)).rejects.toThrow("auditoria caída");
  });
});
