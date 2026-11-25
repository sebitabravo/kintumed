import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { cargarClavesKpi, cargarDatosKpi } from "./kpi";

type RespuestaMock = { data: unknown; error: unknown };
type LlamadaMock = { tabla: string; metodos: Array<[string, unknown[]]> };

function crearMockSupabase(respuestas: Record<string, RespuestaMock | RespuestaMock[]>) {
  const llamadas: LlamadaMock[] = [];
  const indices: Record<string, number> = {};

  const supabase = {
    from: vi.fn((tabla: string) => {
      const entrada = respuestas[tabla];
      let resp: RespuestaMock;
      if (Array.isArray(entrada)) {
        const idx = indices[tabla] ?? 0;
        indices[tabla] = idx + 1;
        resp = entrada[idx] ?? { data: [], error: null };
      } else {
        resp = entrada ?? { data: [], error: null };
      }

      const metodos: Array<[string, unknown[]]> = [];
      llamadas.push({ tabla, metodos });

      const registrar =
        (nombre: string) =>
        (...args: unknown[]) => {
          metodos.push([nombre, args]);
          return cadena;
        };

      const cadena: Record<string, unknown> = {
        select: vi.fn(registrar("select")),
        gte: vi.fn(registrar("gte")),
        lt: vi.fn(registrar("lt")),
        lte: vi.fn(registrar("lte")),
        eq: vi.fn(registrar("eq")),
        in: vi.fn(registrar("in")),
        or: vi.fn(registrar("or")),
        order: vi.fn(registrar("order")),
        limit: vi.fn(registrar("limit")),
        range: vi.fn(async (...args: unknown[]) => {
          metodos.push(["range", args]);
          return resp;
        }),
        then: (resolve: (v: unknown) => void) => Promise.resolve(resp).then(resolve),
      };
      return cadena;
    }),
  } as unknown as SupabaseClient;

  return { supabase, llamadas };
}

function crearFilaEvento(id: string, ocurridoEn: string) {
  return {
    id,
    agregado: "atencion",
    agregado_id: "a1",
    tipo: "hito_despacho",
    datos: null,
    origen: "web",
    ocurrido_en: ocurridoEn,
    recibido_en: ocurridoEn,
  };
}

describe("cargarClavesKpi", () => {
  it("mapea id, codigo, descripcion y vigente, y retorna null en error", async () => {
    const { supabase, llamadas } = crearMockSupabase({
      clave_traslado: {
        data: [
          { id: 1, descripcion: "Clave Uno", vigente: true },
          { id: 6, descripcion: "Domicilio", vigente: false },
          { id: 2, descripcion: "Sin bandera" },
        ],
        error: null,
      },
    });

    const claves = await cargarClavesKpi(supabase);
    expect(claves).toEqual([
      { id: 1, codigo: "1", descripcion: "Clave Uno", vigente: true },
      { id: 6, codigo: "6", descripcion: "Domicilio", vigente: false },
      { id: 2, codigo: "2", descripcion: "Sin bandera", vigente: true },
    ]);
    expect(llamadas[0]?.tabla).toBe("clave_traslado");
    expect(llamadas[0]?.metodos).toContainEqual(["select", ["id, descripcion, vigente"]]);
    expect(llamadas[0]?.metodos).toContainEqual(["order", ["id", { ascending: true }]]);

    const { supabase: supabaseError } = crearMockSupabase({
      clave_traslado: { data: null, error: { message: "permission denied" } },
    });
    expect(await cargarClavesKpi(supabaseError)).toBeNull();
  });
});

describe("cargarDatosKpi (KIN-026)", () => {
  it("detiene una lectura que supera el presupuesto acumulado de filas", async () => {
    const { supabase, llamadas } = crearMockSupabase({
      solicitud_traslado: { data: [{ id: "s1" }], error: null },
      atencion_traslado: { data: [{ id: "a1" }], error: null },
      evento: { data: [crearFilaEvento("e1", "2026-10-10T10:15:00.000Z")], error: null },
    });

    expect(await cargarDatosKpi(supabase, {}, { maxFilas: 2 })).toEqual({ ok: false, limite: true });
    expect(llamadas.map(({ tabla }) => tabla)).not.toContain("entrega_paciente");
  });

  it("normaliza filas de claves, solicitudes, atenciones, eventos, entregas y exportaciones", async () => {
    const { supabase } = crearMockSupabase({
      clave_traslado: { data: [{ id: 6, descripcion: "Domicilio", vigente: true }], error: null },
      solicitud_traslado: {
        data: [{ id: "s1", clave_id: 6, recibida_en: "2026-10-10T10:00:00.000Z" }],
        error: null,
      },
      atencion_traslado: { data: [{ id: "a1", solicitud_id: "s1" }], error: null },
      evento: {
        data: [crearFilaEvento("e1", "2026-10-10T10:15:00.000Z")],
        error: null,
      },
      entrega_paciente: { data: [{ atencion_id: "a1" }], error: null },
      exportacion_estadistica: { data: [], error: null },
    });

    const res = await cargarDatosKpi(supabase, { desde: "2026-10-01", hasta: "2026-10-31", claveId: 6 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.datos.claves).toHaveLength(1);
      expect(res.datos.claves[0]?.vigente).toBe(true);
      expect(res.datos.solicitudes).toHaveLength(1);
      expect(res.datos.atenciones).toHaveLength(1);
      expect(res.datos.eventos).toHaveLength(1);
      expect(res.datos.entregasAtencionIds).toEqual(["a1"]);
    }
  });

  it("retorna ok: false si alguna consulta falla", async () => {
    const { supabase } = crearMockSupabase({
      clave_traslado: { data: null, error: { message: "permission denied" } },
    });

    const res = await cargarDatosKpi(supabase, {});
    expect(res).toEqual({ ok: false });
  });

  it("omite atenciones, eventos y entregas cuando filtro de solicitud no arroja filas", async () => {
    const { supabase, llamadas } = crearMockSupabase({
      clave_traslado: { data: [{ id: 6, descripcion: "Domicilio", vigente: true }], error: null },
      solicitud_traslado: { data: [], error: null },
      exportacion_estadistica: { data: [], error: null },
    });

    const res = await cargarDatosKpi(supabase, { desde: "2026-10-01", hasta: "2026-10-31", claveId: 6 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.datos.solicitudes).toEqual([]);
      expect(res.datos.atenciones).toEqual([]);
      expect(res.datos.eventos).toEqual([]);
      expect(res.datos.entregasAtencionIds).toEqual([]);
    }
    const tablas = llamadas.map((l) => l.tabla);
    expect(tablas).not.toContain("evento");
    expect(tablas).not.toContain("entrega_paciente");
    expect(tablas).not.toContain("atencion_traslado");
  });

  it("filtra atenciones, entregas y eventos por ids relacionados cuando claveId esta activo", async () => {
    const { supabase, llamadas } = crearMockSupabase({
      clave_traslado: { data: [{ id: 6, descripcion: "Domicilio", vigente: true }], error: null },
      solicitud_traslado: {
        data: [{ id: "s1", clave_id: 6, recibida_en: "2026-10-10T10:00:00.000Z" }],
        error: null,
      },
      atencion_traslado: { data: [{ id: "a1", solicitud_id: "s1" }], error: null },
      evento: { data: [], error: null },
      entrega_paciente: { data: [{ atencion_id: "a1" }], error: null },
      exportacion_estadistica: { data: [], error: null },
    });

    const res = await cargarDatosKpi(supabase, { claveId: 6 });
    expect(res.ok).toBe(true);

    const llamadaAtencion = llamadas.find((l) => l.tabla === "atencion_traslado");
    const llamadaEntrega = llamadas.find((l) => l.tabla === "entrega_paciente");
    const llamadaEvento = llamadas.find((l) => l.tabla === "evento");

    expect(llamadaAtencion?.metodos).toContainEqual(["in", ["solicitud_id", ["s1"]]]);
    expect(llamadaEntrega?.metodos).toContainEqual(["in", ["atencion_id", ["a1"]]]);
    expect(llamadaEvento?.metodos).toContainEqual(["in", ["agregado_id", ["s1", "a1"]]]);
  });

  it("pagina eventos con cursor keyset .or(...) cuando un lote retorna 1000 filas", async () => {
    const primerLote = Array.from({ length: 1000 }, (_, idx) =>
      crearFilaEvento(`e-${idx + 1}`, idx === 999 ? "2026-10-10T12:00:00.000Z" : "2026-10-10T10:00:00.000Z"),
    );
    const segundoLote = [crearFilaEvento("e-1001", "2026-10-10T12:05:00.000Z")];

    const { supabase, llamadas } = crearMockSupabase({
      clave_traslado: { data: [], error: null },
      solicitud_traslado: { data: [], error: null },
      atencion_traslado: { data: [], error: null },
      evento: [
        { data: primerLote, error: null },
        { data: segundoLote, error: null },
      ],
      entrega_paciente: { data: [], error: null },
      exportacion_estadistica: { data: [], error: null },
    });

    const res = await cargarDatosKpi(supabase, {});
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.datos.eventos).toHaveLength(1001);
    }

    const llamadasEvento = llamadas.filter((l) => l.tabla === "evento");
    expect(llamadasEvento).toHaveLength(2);
    expect(llamadasEvento[0]?.metodos).toContainEqual(["limit", [1000]]);
    expect(llamadasEvento[1]?.metodos).toContainEqual(["limit", [1000]]);
    expect(llamadasEvento[1]?.metodos).toContainEqual([
      "or",
      ['ocurrido_en.gt."2026-10-10T12:00:00.000Z",and(ocurrido_en.eq."2026-10-10T12:00:00.000Z",id.gt.e-1000)'],
    ]);
  });

  it("aplica filtros de rango y orden determinista a exportacion_estadistica", async () => {
    const { supabase, llamadas } = crearMockSupabase({
      clave_traslado: { data: [], error: null },
      solicitud_traslado: { data: [], error: null },
      exportacion_estadistica: {
        data: [{ hasta: "2026-10-31", generado_en: "2026-11-01T10:00:00.000Z" }],
        error: null,
      },
    });

    const res = await cargarDatosKpi(supabase, { desde: "2026-10-01", hasta: "2026-10-31" });
    expect(res.ok).toBe(true);

    const llamadaExport = llamadas.find((l) => l.tabla === "exportacion_estadistica");
    expect(llamadaExport?.metodos).toContainEqual(["gte", ["hasta", "2026-10-01"]]);
    expect(llamadaExport?.metodos).toContainEqual(["lte", ["hasta", "2026-10-31"]]);
    expect(llamadaExport?.metodos).toContainEqual(["order", ["id", { ascending: true }]]);
  });

  it("mapea atencion_id validos desde entrega_paciente a entregasAtencionIds", async () => {
    const { supabase } = crearMockSupabase({
      clave_traslado: { data: [], error: null },
      solicitud_traslado: { data: [], error: null },
      atencion_traslado: { data: [], error: null },
      evento: { data: [], error: null },
      entrega_paciente: {
        data: [{ atencion_id: "a1" }, { atencion_id: 999 }, { atencion_id: "a2" }],
        error: null,
      },
      exportacion_estadistica: { data: [], error: null },
    });

    const res = await cargarDatosKpi(supabase, {});
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.datos.entregasAtencionIds).toEqual(["a1", "a2"]);
    }
  });
});
