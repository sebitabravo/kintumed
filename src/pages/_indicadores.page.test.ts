import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const adaptador = vi.hoisted(() => ({ cargarDatosKpi: vi.fn() }));
vi.mock("@/lib/supabase/kpi", () => adaptador);

import IndicadoresPage from "./consola/indicadores.astro";

describe("página /consola/indicadores (KIN-026)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: {
        claves: [{ id: 4, codigo: "4", descripcion: "Traslado a otro centro" }],
        solicitudes: [
          { id: "00000000-0000-4000-8000-000000000001", claveId: 4, recibidaEn: "2026-10-10T10:00:00.000Z" },
        ],
        atenciones: [
          { id: "00000000-0000-4000-8000-000000000011", solicitudId: "00000000-0000-4000-8000-000000000001" },
        ],
        eventos: [
          {
            id: "e1",
            agregado: "atencion",
            agregadoId: "00000000-0000-4000-8000-000000000011",
            tipo: "hito_despacho",
            datos: null,
            origen: "web",
            ocurridoEn: "2026-10-10T10:15:00.000Z",
            recibidoEn: "2026-10-10T10:15:00.000Z",
          },
        ],
        exportaciones: [],
      },
    });
  });

  const render = (rol: string, query = "") =>
    container.renderToResponse(IndicadoresPage, {
      request: new Request(`http://localhost:4321/consola/indicadores${query}`),
      locals: {
        supabase: {},
        user: { id: "550e8400-e29b-41d4-a716-446655440001", rol, email: `${rol}@kintumed.local` },
      } as unknown as App.Locals,
    });

  it("muestra los 12 KPI y supresión RNF-12 a jefatura", async () => {
    const resp = await render("jefatura");
    const html = await resp.text();
    expect(resp.status).toBe(200);
    expect(resp.headers.get("Cache-Control")).toBe("private, no-store");
    expect(html).toContain("KPI-P1");
    expect(html).toContain("KPI-S6");
    expect(html).toContain("Suprimido (RNF-12)");
    expect(html).not.toContain("PAC-");
  });

  it.each(["operadora", "gestor_cama", "tripulacion", "admin", "auditor"])(
    "deniega 403 a %s sin consultar la base",
    async (rol) => {
      const resp = await render(rol);
      const html = await resp.text();
      expect(resp.status).toBe(403);
      expect(html).toContain("Solo el rol de Jefatura puede consultar estos indicadores.");
      expect(adaptador.cargarDatosKpi).not.toHaveBeenCalled();
    },
  );

  it("responde 400 si el rango de fechas es inválido", async () => {
    const resp = await render("jefatura", "?desde=2026-11-10&hasta=2026-10-01");
    expect(resp.status).toBe(400);
    expect(adaptador.cargarDatosKpi).not.toHaveBeenCalled();
  });

  it("responde 500 con mensaje de error si falla la lectura", async () => {
    adaptador.cargarDatosKpi.mockResolvedValue({ ok: false });
    const resp = await render("jefatura");
    const html = await resp.text();
    expect(resp.status).toBe(500);
    expect(html).toContain("No fue posible calcular los indicadores.");
  });

  it("muestra estado vacío en desglose KPI-P5, grilla intermedia y cifras alineadas a la derecha", async () => {
    const resp = await render("jefatura");
    const html = await resp.text();
    expect(html).toContain("md:grid-cols-2 lg:grid-cols-3");
    expect(html).toContain("text-right");
    expect(html).toContain("focus-visible:-outline-offset-2");

    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: { claves: [], solicitudes: [], atenciones: [], eventos: [], exportaciones: [] },
    });
    const respVacia = await render("jefatura");
    const htmlVacio = await respVacia.text();
    expect(respVacia.status).toBe(200);
    expect(htmlVacio).toContain("Sin despachos por clave en el período");
    expect(htmlVacio.split("desglose-kpi-p5")[1]).not.toContain("<tbody");

    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: {
        claves: [{ id: 4, codigo: "4", descripcion: "Traslado a otro centro" }],
        solicitudes: [],
        atenciones: [],
        eventos: [],
        exportaciones: [],
      },
    });
    const respCatalogoSinDespachos = await render("jefatura");
    const htmlSinDespachos = await respCatalogoSinDespachos.text();
    expect(respCatalogoSinDespachos.status).toBe(200);
    expect(htmlSinDespachos).toContain("Sin despachos por clave en el período");
    expect(htmlSinDespachos.split("desglose-kpi-p5")[1]).not.toContain("<tbody");
  });
});

