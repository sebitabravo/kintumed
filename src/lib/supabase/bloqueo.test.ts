import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { MAX_INTENTOS_FALLIDOS, MINUTOS_BLOQUEO } from "@/lib/login";
import { confirmarExitoLogin, reservarIntentoLogin } from "./bloqueo";

const AHORA = new Date("2026-01-01T12:00:00.000Z");
const clienteCon = (rpc: ReturnType<typeof vi.fn>): SupabaseClient => ({ rpc }) as unknown as SupabaseClient;

describe("reservarIntentoLogin", () => {
  it("llama a la función de la base con el límite y la duración de login.ts", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });

    await expect(reservarIntentoLogin(clienteCon(rpc), "cuenta:prueba", AHORA)).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith("reservar_intento_login", {
      p_recurso: "cuenta:prueba",
      p_ahora: AHORA.toISOString(),
      p_max_intentos: MAX_INTENTOS_FALLIDOS,
      p_minutos_bloqueo: MINUTOS_BLOQUEO,
    });
  });

  it("devuelve false cuando la base rechaza el intento", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });

    await expect(reservarIntentoLogin(clienteCon(rpc), "cuenta:prueba", AHORA)).resolves.toBe(false);
  });

  it("lanza si la base no responde, para que el login falle cerrado", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "sin conexión" } });

    await expect(reservarIntentoLogin(clienteCon(rpc), "cuenta:prueba", AHORA)).rejects.toThrow(/sin conexión/);
  });
});

describe("confirmarExitoLogin", () => {
  it("confirma el éxito de la cuenta en la base", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });

    await confirmarExitoLogin(clienteCon(rpc), "cuenta:prueba");
    expect(rpc).toHaveBeenCalledWith("confirmar_intento_login", { p_recurso: "cuenta:prueba", p_exito: true });
  });
});
