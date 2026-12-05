import { describe, expect, it, vi } from "vitest";
import type { PuertoAdminUsuarios } from "./servicio-usuarios";
import { procesarAltaCuenta, procesarRestablecimiento } from "./clave-http";

const ADMIN_ID = "00000000-0000-4000-8000-00000000000a";
const OBJETIVO_ID = "00000000-0000-4000-8000-00000000000b";
const NUEVA_ID = "00000000-0000-4000-8000-0000000000c1";
const CLAVE_FIJA = "Clave-Temporal-0001";
const generar = () => CLAVE_FIJA;

const formulario = (campos: Record<string, string>): Request =>
  new Request("http://localhost:4321/admin/usuarios/nueva", {
    method: "POST",
    body: new URLSearchParams(campos),
  });

const crearPuerto = (sobrescribe: Partial<PuertoAdminUsuarios> = {}) => {
  const puerto = {
    leerUsuario: vi.fn(async (id: string) =>
      id === ADMIN_ID ? { id, rol: "admin" as const, activo: true } : { id, rol: "operadora" as const, activo: true },
    ),
    crearCuentaAuth: vi.fn(async () => ({ id: NUEVA_ID })),
    eliminarCuentaAuth: vi.fn(async () => true),
    fijarClaveTemporal: vi.fn(async () => ({ ok: true as const })),
    registrarOperacion: vi.fn(async () => undefined),
    registrarUsuario: vi.fn(async () => ({ ok: true as const })),
    cambiarUsuario: vi.fn(async () => ({ ok: true as const })),
    revocarSesiones: vi.fn(async () => ({ ok: true as const })),
    registrarRechazo: vi.fn(async () => undefined),
    listarUsuarios: vi.fn(async () => ({ filas: [], total: 0, tamanoPagina: 50 })),
    ...sobrescribe,
  };
  return puerto as typeof puerto & Record<keyof PuertoAdminUsuarios, ReturnType<typeof vi.fn>>;
};

const ALTA = { correo: "nueva.sintetica@kintumed.test", rol: "operadora", nombreVisible: "Nueva sintética" };

describe("procesarAltaCuenta", () => {
  it("crea la cuenta y devuelve la clave temporal una sola vez, con el correo", async () => {
    const puerto = crearPuerto();

    const res = await procesarAltaCuenta({ request: formulario(ALTA), actorId: ADMIN_ID, obtenerPuerto: () => puerto, generar });

    expect(res).toEqual({ tipo: "clave", claveTemporal: CLAVE_FIJA, correo: ALTA.correo });
    expect(puerto.crearCuentaAuth).toHaveBeenCalledWith(ALTA.correo, CLAVE_FIJA);
  });

  it("ignora la clave escrita por el administrador: el formulario ya no la envía", async () => {
    const puerto = crearPuerto();

    const res = await procesarAltaCuenta({
      request: formulario({ ...ALTA, contrasenaInicial: "clave-elegida-por-admin" }),
      actorId: ADMIN_ID,
      obtenerPuerto: () => puerto,
      generar,
    });

    expect(res).toEqual({ tipo: "aviso", codigo: "datos_invalidos" });
    expect(puerto.crearCuentaAuth).not.toHaveBeenCalled();
  });

  it("responde con aviso y sin clave si el correo ya existe", async () => {
    const puerto = crearPuerto({ crearCuentaAuth: vi.fn(async () => ({ error: "correo_duplicado" as const })) });

    const res = await procesarAltaCuenta({ request: formulario(ALTA), actorId: ADMIN_ID, obtenerPuerto: () => puerto, generar });

    expect(res).toEqual({ tipo: "aviso", codigo: "correo_duplicado" });
  });

  it("no devuelve la clave si el servicio lanza una excepción", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const puerto = crearPuerto({ registrarUsuario: vi.fn(async () => { throw new Error("bd caída"); }) });

    const res = await procesarAltaCuenta({ request: formulario(ALTA), actorId: ADMIN_ID, obtenerPuerto: () => puerto, generar });

    expect(res).toEqual({ tipo: "aviso", codigo: "error_interno" });
    expect(JSON.stringify(res)).not.toContain(CLAVE_FIJA);
    consola.mockRestore();
  });

  it("registra solo la etiqueta del fallo, nunca la clave", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const puerto = crearPuerto({ registrarUsuario: vi.fn(async () => { throw new Error("bd caída"); }) });

    await procesarAltaCuenta({ request: formulario(ALTA), actorId: ADMIN_ID, obtenerPuerto: () => puerto, generar });

    expect(JSON.stringify(consola.mock.calls)).not.toContain(CLAVE_FIJA);
    consola.mockRestore();
  });
});

describe("procesarRestablecimiento", () => {
  // Un Request solo puede leerse una vez: cada caso recibe el suyo.
  const confirmado = () => formulario({ confirmar: "restablecer" });

  it("devuelve la clave temporal solo cuando el restablecimiento está completo", async () => {
    const puerto = crearPuerto();

    const res = await procesarRestablecimiento({
      request: confirmado(),
      actorId: ADMIN_ID,
      objetivoId: OBJETIVO_ID,
      obtenerPuerto: () => puerto,
      generar,
    });

    expect(res).toEqual({ tipo: "clave", claveTemporal: CLAVE_FIJA });
    expect(puerto.fijarClaveTemporal).toHaveBeenCalledWith(OBJETIVO_ID, CLAVE_FIJA);
  });

  it("exige la casilla de confirmación antes de tocar la cuenta", async () => {
    const puerto = crearPuerto();

    const res = await procesarRestablecimiento({
      request: formulario({}),
      actorId: ADMIN_ID,
      objetivoId: OBJETIVO_ID,
      obtenerPuerto: () => puerto,
      generar,
    });

    expect(res).toEqual({ tipo: "aviso", codigo: "confirmacion_requerida" });
    expect(puerto.fijarClaveTemporal).not.toHaveBeenCalled();
  });

  it("rechaza un identificador de cuenta que no es UUID", async () => {
    const puerto = crearPuerto();

    const res = await procesarRestablecimiento({
      request: confirmado(),
      actorId: ADMIN_ID,
      objetivoId: "no-es-uuid",
      obtenerPuerto: () => puerto,
      generar,
    });

    expect(res).toEqual({ tipo: "aviso", codigo: "datos_invalidos" });
    expect(puerto.fijarClaveTemporal).not.toHaveBeenCalled();
  });

  it("muestra el aviso autorestablecimiento y no fija clave", async () => {
    const puerto = crearPuerto();

    const res = await procesarRestablecimiento({
      request: confirmado(),
      actorId: ADMIN_ID,
      objetivoId: ADMIN_ID,
      obtenerPuerto: () => puerto,
      generar,
    });

    expect(res).toEqual({ tipo: "aviso", codigo: "autorestablecimiento" });
  });

  it("no devuelve clave si la auditoría de éxito lanza: la clave no llega a la pantalla", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const puerto = crearPuerto({ registrarOperacion: vi.fn(async () => { throw new Error("auditoría caída"); }) });

    const res = await procesarRestablecimiento({
      request: confirmado(),
      actorId: ADMIN_ID,
      objetivoId: OBJETIVO_ID,
      obtenerPuerto: () => puerto,
      generar,
    });

    expect(res).toEqual({ tipo: "aviso", codigo: "error_interno" });
    expect(JSON.stringify(res)).not.toContain(CLAVE_FIJA);
    consola.mockRestore();
  });
});
