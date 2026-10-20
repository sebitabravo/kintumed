import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { direccionCliente, registrarAcceso, type EntradaAuditoria } from "./auditoria";

const ENTRADA: EntradaAuditoria = {
  usuarioId: "00000000-0000-4000-8000-000000000001",
  accion: "acceso_denegado",
  recurso: "/admin",
  resultado: "rechazo",
  ip: "203.0.113.7",
  userAgent: "navegador-sintetico",
  ocurridoEn: new Date("2026-10-18T12:00:00.000Z"),
};

const clienteQueInserta = (insert: ReturnType<typeof vi.fn>) =>
  ({ from: vi.fn(() => ({ insert })) }) as unknown as SupabaseClient;

describe("direccionCliente", () => {
  it("devuelve la IP que expone el adaptador", () => {
    expect(direccionCliente({ clientAddress: "203.0.113.7" })).toBe("203.0.113.7");
  });

  it("devuelve null cuando el adaptador no expone la IP", () => {
    const contexto = {
      get clientAddress(): string {
        throw new Error("sin direccion de cliente");
      },
    };
    expect(direccionCliente(contexto)).toBeNull();
  });

  it("devuelve null cuando la IP llega vacía", () => {
    expect(direccionCliente({ clientAddress: "" })).toBeNull();
  });
});

describe("registrarAcceso", () => {
  it("inserta en auditoria_acceso con las columnas en snake_case", async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    const admin = clienteQueInserta(insert);

    await registrarAcceso(admin, ENTRADA);

    expect(admin.from).toHaveBeenCalledWith("auditoria_acceso");
    expect(insert).toHaveBeenCalledWith({
      usuario_id: ENTRADA.usuarioId,
      accion: "acceso_denegado",
      recurso: "/admin",
      resultado: "rechazo",
      ip: "203.0.113.7",
      user_agent: "navegador-sintetico",
      ocurrido_en: "2026-10-18T12:00:00.000Z",
    });
  });

  it("lanza un error con el mensaje de Supabase cuando la inserción falla", async () => {
    const insert = vi.fn().mockResolvedValue({ error: { message: "permiso denegado" } });

    await expect(registrarAcceso(clienteQueInserta(insert), ENTRADA)).rejects.toThrow(
      "No se pudo registrar el acceso en auditoria_acceso: permiso denegado",
    );
  });
});
