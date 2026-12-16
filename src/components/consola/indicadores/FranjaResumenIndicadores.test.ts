import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import FranjaResumenIndicadores from "./FranjaResumenIndicadores.astro";
import type { IndicadorKpi } from "@/lib/kpi/indicadores";

const kpi = (codigo: string, estado: IndicadorKpi["estado"], cumpleMeta: boolean | null): IndicadorKpi => ({
  codigo: codigo as IndicadorKpi["codigo"],
  grupo: codigo.startsWith("KPI-P") ? "proceso" : "servicio",
  nombre: `Nombre ${codigo}`,
  meta: "Meta de ejemplo",
  formula: "Fórmula de ejemplo",
  estado,
  valorTexto: "10,0 %",
  detalle: "Detalle de ejemplo",
  muestra: null,
  cumpleMeta,
});

describe("FranjaResumenIndicadores (port Hanami: cifras antes de las tablas)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  const render = (kpis: IndicadorKpi[]) =>
    container.renderToString(FranjaResumenIndicadores, { props: { kpis } });

  const conteo = (html: string, tile: string): string =>
    html.match(new RegExp(`data-tile="${tile}"[\\s\\S]*?text-heading-large[^>]*>([^<]+)<`))![1]!;

  it("deriva los conteos solo de los KPI recibidos, sin consultas nuevas", async () => {
    const html = await render([
      kpi("KPI-P1", "medido", true),
      kpi("KPI-P4", "medido", true),
      kpi("KPI-P5", "medido", false),
      kpi("KPI-P6", "medido", null),
      kpi("KPI-S4", "informativo", null),
      kpi("KPI-P2", "fuente_externa", null),
      kpi("KPI-S1", "fuente_externa", null),
      kpi("KPI-S5", "fuente_externa", null),
      kpi("KPI-S2", "sin_datos", null),
    ]);

    expect(conteo(html, "total")).toBe("9");
    expect(conteo(html, "cumplen-meta")).toBe("2");
    expect(conteo(html, "bajo-meta")).toBe("1");
    expect(conteo(html, "sin-linea-base-informativo")).toBe("2");
    expect(conteo(html, "fuente-externa")).toBe("3");
  });

  it("explica la marca de fuente externa una sola vez y cifra en tabular", async () => {
    const html = await render([]);
    const explicacion =
      "«Fuente externa» señala indicadores medidos fuera de la aplicación; el detalle de cada fila indica el método.";

    expect(explicacion.split("«Fuente externa»")).toHaveLength(2);
    expect(html.split("«Fuente externa» señala indicadores medidos fuera de la aplicación")).toHaveLength(2);
    expect((html.match(/data-tile=/g) ?? []).length).toBe(5);
    expect(html).toContain("tabular-nums");
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Resumen de los indicadores"');
  });
});
