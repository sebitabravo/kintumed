import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { cargarResumenCierre } from "./cierre";

const ATENCION_ID = "00000000-0000-4000-8000-000000000201";

const clienteRpc = (resultado: { data: unknown; error: { code: string } | null }) =>
  ({ rpc: async () => resultado }) as unknown as SupabaseClient;

describe("cargarResumenCierre (KIN-025, CU-23)", () => {
  it("devuelve estado y faltantes validados", async () => {
    const data = { estado: "entregada", faltantes: ["hito_disponible"] };
    expect(await cargarResumenCierre(clienteRpc({ data, error: null }), ATENCION_ID)).toEqual({
      ok: true,
      resumen: data,
    });
  });

  it.each([
    ["P0002", "no_encontrada"],
    ["42501", "no_autorizado"],
    ["XX000", "error"],
  ] as const)("traduce el código %s a %s", async (code, motivo) => {
    expect(await cargarResumenCierre(clienteRpc({ data: null, error: { code } }), ATENCION_ID)).toEqual({
      ok: false,
      motivo,
    });
  });

  it("rechaza una respuesta con forma inesperada", async () => {
    const data = { estado: "entregada", faltantes: "hito_disponible" };
    expect(await cargarResumenCierre(clienteRpc({ data, error: null }), ATENCION_ID)).toEqual({
      ok: false,
      motivo: "error",
    });
  });

  it("no propaga una excepción del cliente", async () => {
    const cliente = {
      rpc: async () => {
        throw new Error("red");
      },
    } as unknown as SupabaseClient;
    expect(await cargarResumenCierre(cliente, ATENCION_ID)).toEqual({ ok: false, motivo: "error" });
  });
});
