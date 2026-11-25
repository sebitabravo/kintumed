import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { cargarOrigenExportacion, registrarExportacion } from "./exportacion";

const fila = (n: number) => ({
  recibida_en: new Date(Date.UTC(2026, 10, 1, 12, 0, 0) + n * 60_000).toISOString(),
  clave_id: 1 + (n % 6),
  recinto: { nombre: "DOMICILIO TEMUCO" },
  atencion_traslado: null,
});

/** Simula PostgREST con un tope de filas por respuesta (`max_rows`), como `supabase/config.toml`. */
function crearSupabase(total: number, topeServidor: number, error: unknown = null) {
  const datos = Array.from({ length: total }, (_, n) => fila(n));
  const rangos: [number, number][] = [];
  const consulta = {
    select: vi.fn(() => consulta),
    gte: vi.fn(() => consulta),
    lt: vi.fn(() => consulta),
    order: vi.fn(() => consulta),
    range: vi.fn((desde: number, hasta: number) => {
      rangos.push([desde, hasta]);
      if (error) return Promise.resolve({ data: null, count: null, error });
      const fin = Math.min(hasta + 1, desde + topeServidor);
      return Promise.resolve({ data: datos.slice(desde, fin), count: total, error: null });
    }),
  };
  const supabase = { from: vi.fn(() => consulta) } as unknown as SupabaseClient;
  return { supabase, consulta, rangos };
}

describe("cargarOrigenExportacion", () => {
  it("pagina y devuelve todas las filas aunque el servidor limite a 1000", async () => {
    const { supabase, rangos } = crearSupabase(2500, 1000);
    const resultado = await cargarOrigenExportacion(supabase, "2026-11-01", "2026-11-30");
    expect(resultado.ok).toBe(true);
    if (resultado.ok) expect(resultado.filas).toHaveLength(2500);
    expect(rangos.map(([desde]) => desde)).toEqual([0, 1000, 2000]);
  });

  it("no pierde filas si el servidor devuelve menos que la página pedida", async () => {
    const { supabase } = crearSupabase(1200, 500);
    const resultado = await cargarOrigenExportacion(supabase, "2026-11-01", "2026-11-30");
    expect(resultado.ok && resultado.filas.length).toBe(1200);
  });

  it("ordena de forma estable para que la paginación no repita ni omita filas", async () => {
    const { supabase, consulta } = crearSupabase(10, 1000);
    await cargarOrigenExportacion(supabase, "2026-11-01", "2026-11-30");
    expect(consulta.order).toHaveBeenNthCalledWith(1, "recibida_en", { ascending: true });
    expect(consulta.order).toHaveBeenNthCalledWith(2, "id", { ascending: true });
  });

  it("devuelve un rango vacío sin error", async () => {
    const { supabase } = crearSupabase(0, 1000);
    const resultado = await cargarOrigenExportacion(supabase, "2026-11-01", "2026-11-30");
    expect(resultado).toEqual({ ok: true, filas: [] });
  });

  it("falla de forma explícita si una página devuelve error", async () => {
    const { supabase } = crearSupabase(10, 1000, { message: "boom" });
    expect(await cargarOrigenExportacion(supabase, "2026-11-01", "2026-11-30")).toEqual({ ok: false });
  });
});

describe("registrarExportacion", () => {
  const entrada = { desde: "2026-11-01", hasta: "2026-11-30", formato: "csv" as const, filas: 1, hashSha256: "a".repeat(64) };
  const conError = (code: string, message: string) =>
    ({ rpc: vi.fn().mockResolvedValue({ data: null, error: { code, message } }) }) as unknown as SupabaseClient;

  it.each([
    ["42501", "permission denied", "rol_no_autorizado"],
    ["P0001", "rol_no_autorizado", "rol_no_autorizado"],
    ["P0001", "rango_invalido", "rango_invalido"],
    ["P0001", "formato_invalido", "formato_invalido"],
    ["P0001", "datos_invalidos", "datos_invalidos"],
    ["XX000", "connection lost", "error_interno"],
  ])("traduce %s / %s a %s", async (code, message, esperado) => {
    expect(await registrarExportacion("actor", entrada, () => conError(code, message))).toEqual({
      ok: false, codigo: esperado,
    });
  });
});
