import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as indicadoresGet } from "./api/indicadores";

const adaptador = vi.hoisted(() => ({ cargarDatosKpi: vi.fn() }));
vi.mock("@/lib/supabase/kpi", () => adaptador);

const crearContexto = (
  opciones: { usuario?: { id: string; rol: string } | null; ruta?: string; origen?: string } = {},
) => {
  const url = new URL(`http://localhost:4321${opciones.ruta ?? "/api/indicadores"}`);
  const headers: Record<string, string> = {};
  if (opciones.origen) headers.Origin = opciones.origen;
  return {
    url,
    request: new Request(url, { headers }),
    locals: {
      user: opciones.usuario === undefined ? { id: "u1", rol: "jefatura" } : opciones.usuario,
      supabase: { from: vi.fn() },
    },
  } as unknown as APIContext;
};

describe("GET /api/indicadores (KIN-026)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: { claves: [], solicitudes: [], atenciones: [], eventos: [], exportaciones: [] },
    });
  });

  it("retorna los 12 KPI para jefatura con Cache-Control no-store", async () => {
    const resp = await indicadoresGet(crearContexto());
    const cuerpo = await resp.json();
    expect(resp.status).toBe(200);
    expect(resp.headers.get("Cache-Control")).toContain("no-store");
    expect(cuerpo.kpis).toHaveLength(12);
    expect(adaptador.cargarDatosKpi).toHaveBeenCalledTimes(1);
  });

  it("rechaza sin sesión (401) y roles distintos de jefatura (403)", async () => {
    const sinSesion = await indicadoresGet(crearContexto({ usuario: null }));
    expect(sinSesion.status).toBe(401);

    for (const rol of ["operadora", "gestor_cama", "tripulacion", "admin", "auditor"]) {
      const denegado = await indicadoresGet(crearContexto({ usuario: { id: "u2", rol } }));
      expect(denegado.status).toBe(403);
    }
    expect(adaptador.cargarDatosKpi).not.toHaveBeenCalled();
  });

  it("rechaza origen inválido (403) y filtros inválidos (400)", async () => {
    const origenMalo = await indicadoresGet(crearContexto({ origen: "https://evil.example" }));
    expect(origenMalo.status).toBe(403);

    const filtroMalo = await indicadoresGet(
      crearContexto({ ruta: "/api/indicadores?desde=2026-11-10&hasta=2026-10-01" }),
    );
    expect(filtroMalo.status).toBe(400);

    const hpp = await indicadoresGet(
      crearContexto({ ruta: "/api/indicadores?desde=2026-10-01&desde=2026-11-01" }),
    );
    expect(hpp.status).toBe(400);
    expect(await hpp.json()).toEqual({ error: "filtros_invalidos" });
    expect(adaptador.cargarDatosKpi).not.toHaveBeenCalled();
  });

  it("devuelve 500 si falla el adaptador", async () => {
    adaptador.cargarDatosKpi.mockResolvedValue({ ok: false });
    const resp = await indicadoresGet(crearContexto());
    expect(resp.status).toBe(500);
  });

  it("pide un período menor si la consulta excede el presupuesto de filas", async () => {
    adaptador.cargarDatosKpi.mockResolvedValue({ ok: false, limite: true });
    const resp = await indicadoresGet(crearContexto());
    expect(resp.status).toBe(422);
    expect(await resp.json()).toEqual({ error: "periodo_demasiado_amplio" });
  });
});
