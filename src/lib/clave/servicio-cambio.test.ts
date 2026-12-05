import { describe, expect, it, vi } from "vitest";
import { cambiarClavePropia, type PuertoCambioClave } from "./servicio-cambio";

const USUARIO = { id: "00000000-0000-4000-8000-00000000000b", correo: "operadora.sintetica@kintumed.test" };
const ENTRADA = { claveActual: "clave-actual-vieja-1", claveNueva: "clave-nueva-segura-2026" };

const crearPuerto = (sobrescribe: Partial<PuertoCambioClave> = {}) => {
  const puerto = {
    reservarIntento: vi.fn(async () => true),
    confirmarIntento: vi.fn(async () => undefined),
    verificarClaveActual: vi.fn(async () => true),
    fijarClavePropia: vi.fn(async () => ({ ok: true as const })),
    registrarAuditoria: vi.fn(async () => undefined),
    ...sobrescribe,
  };
  return puerto as typeof puerto & Record<keyof PuertoCambioClave, ReturnType<typeof vi.fn>>;
};

describe("cambiarClavePropia", () => {
  it("verifica la clave actual, fija la nueva y audita el éxito", async () => {
    const puerto = crearPuerto();

    const res = await cambiarClavePropia(puerto, USUARIO, ENTRADA);

    expect(res).toEqual({ ok: true, valor: undefined });
    expect(puerto.verificarClaveActual).toHaveBeenCalledWith(USUARIO.correo, ENTRADA.claveActual);
    expect(puerto.fijarClavePropia).toHaveBeenCalledWith(USUARIO.id, ENTRADA.claveNueva);
    expect(puerto.registrarAuditoria).toHaveBeenCalledWith(USUARIO.id, "exito");
  });

  it("rechaza una clave actual incorrecta sin fijar nada y audita el rechazo", async () => {
    const puerto = crearPuerto({ verificarClaveActual: vi.fn(async () => false) });

    const res = await cambiarClavePropia(puerto, USUARIO, ENTRADA);

    expect(res).toEqual({ ok: false, estado: 422, codigo: "clave_actual_incorrecta" });
    expect(puerto.fijarClavePropia).not.toHaveBeenCalled();
    expect(puerto.registrarAuditoria).toHaveBeenCalledWith(USUARIO.id, "rechazo");
  });

  it("devuelve el código de Auth si la clave nueva es débil y no audita éxito", async () => {
    const puerto = crearPuerto({
      fijarClavePropia: vi.fn(async () => ({ ok: false as const, codigo: "clave_debil" })),
    });

    const res = await cambiarClavePropia(puerto, USUARIO, ENTRADA);

    expect(res).toEqual({ ok: false, estado: 422, codigo: "clave_debil" });
    expect(puerto.registrarAuditoria).toHaveBeenCalledWith(USUARIO.id, "rechazo");
    expect(puerto.registrarAuditoria).not.toHaveBeenCalledWith(USUARIO.id, "exito");
  });

  it("nunca escribe una clave en la auditoría", async () => {
    const puerto = crearPuerto({ verificarClaveActual: vi.fn(async () => false) });

    await cambiarClavePropia(puerto, USUARIO, ENTRADA);

    expect(JSON.stringify(puerto.registrarAuditoria.mock.calls)).not.toContain(ENTRADA.claveNueva);
    expect(JSON.stringify(puerto.registrarAuditoria.mock.calls)).not.toContain(ENTRADA.claveActual);
  });

  it("propaga un fallo de infraestructura: no informa éxito ni cambio", async () => {
    const puerto = crearPuerto({
      verificarClaveActual: vi.fn(async () => {
        throw new Error("auth caído");
      }),
    });

    await expect(cambiarClavePropia(puerto, USUARIO, ENTRADA)).rejects.toThrow("auth caído");
    expect(puerto.fijarClavePropia).not.toHaveBeenCalled();
  });

  it("con la cuenta bloqueada no verifica la clave actual y audita el rechazo", async () => {
    const puerto = crearPuerto({ reservarIntento: vi.fn(async () => false) });

    const res = await cambiarClavePropia(puerto, USUARIO, ENTRADA);

    expect(res).toEqual({ ok: false, estado: 429, codigo: "clave_bloqueada" });
    expect(puerto.reservarIntento).toHaveBeenCalledWith(USUARIO.correo);
    expect(puerto.verificarClaveActual).not.toHaveBeenCalled();
    expect(puerto.fijarClavePropia).not.toHaveBeenCalled();
    expect(puerto.registrarAuditoria).toHaveBeenCalledWith(USUARIO.id, "rechazo");
  });

  it("una clave actual incorrecta consume el intento y no lo confirma", async () => {
    const puerto = crearPuerto({ verificarClaveActual: vi.fn(async () => false) });

    await cambiarClavePropia(puerto, USUARIO, ENTRADA);

    expect(puerto.reservarIntento).toHaveBeenCalledWith(USUARIO.correo);
    expect(puerto.confirmarIntento).not.toHaveBeenCalled();
  });

  it("la clave actual correcta confirma el intento y libera el contador", async () => {
    const puerto = crearPuerto();

    await cambiarClavePropia(puerto, USUARIO, ENTRADA);

    expect(puerto.confirmarIntento).toHaveBeenCalledWith(USUARIO.correo);
  });
});
