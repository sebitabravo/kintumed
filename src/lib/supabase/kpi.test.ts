import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { cargarDatosKpi } from "./kpi";

function crearMockSupabase(respuestas: Record<string, { data: unknown; error: unknown }>) {
  return {
    from: vi.fn((tabla: string) => {
      const resp = respuestas[tabla] ?? { data: [], error: null };
      const cadena = {
        select: vi.fn(() => cadena),
        gte: vi.fn(() => cadena),
        lt: vi.fn(() => cadena),
        lte: vi.fn(() => cadena),
        eq: vi.fn(() => cadena),
        order: vi.fn(() => cadena),
        range: vi.fn(async () => resp),
        then: (resolve: (v: unknown) => void) => Promise.resolve(resp).then(resolve),
      };
      return cadena;
    }),
  } as unknown as SupabaseClient;
}

describe("cargarDatosKpi (KIN-026)", () => {
  it("normaliza filas de claves, solicitudes, atenciones, eventos y exportaciones", async () => {
    const supabase = crearMockSupabase({
      clave_traslado: { data: [{ id: 6, codigo: "6", descripcion: "Domicilio" }], error: null },
      solicitud_traslado: {
        data: [{ id: "s1", clave_id: 6, recibida_en: "2026-10-10T10:00:00.000Z" }],
        error: null,
      },
      atencion_traslado: { data: [{ id: "a1", solicitud_id: "s1" }], error: null },
      evento: {
        data: [
          {
            id: "e1",
            agregado: "atencion",
            agregado_id: "a1",
            tipo: "hito_despacho",
            datos: null,
            origen: "web",
            ocurrido_en: "2026-10-10T10:15:00.000Z",
            recibido_en: "2026-10-10T10:15:00.000Z",
          },
        ],
        error: null,
      },
      exportacion_estadistica: { data: [], error: null },
    });

    const res = await cargarDatosKpi(supabase, { desde: "2026-10-01", hasta: "2026-10-31", claveId: 6 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.datos.claves).toHaveLength(1);
      expect(res.datos.solicitudes).toHaveLength(1);
      expect(res.datos.atenciones).toHaveLength(1);
      expect(res.datos.eventos).toHaveLength(1);
    }
  });

  it("retorna ok: false si alguna consulta falla", async () => {
    const supabase = crearMockSupabase({
      clave_traslado: { data: null, error: { message: "permission denied" } },
    });

    const res = await cargarDatosKpi(supabase, {});
    expect(res).toEqual({ ok: false });
  });
});
