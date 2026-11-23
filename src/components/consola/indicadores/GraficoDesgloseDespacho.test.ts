import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import GraficoDesgloseDespacho from "./GraficoDesgloseDespacho.astro";
import type { DesgloseDespachoClave } from "@/lib/kpi/indicadores";

const fila = (sobre: Partial<DesgloseDespachoClave>): DesgloseDespachoClave => ({
  claveId: 4,
  etiquetaClave: "4 · Traslado a otro centro",
  estado: "visible",
  conteo: 10,
  p50Min: 20,
  p90Min: 31,
  ...sobre,
});

describe("GraficoDesgloseDespacho (T6/S2: gráfico presentacional del desglose KPI-P5)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  const render = (filas: DesgloseDespachoClave[]) =>
    container.renderToString(GraficoDesgloseDespacho, { props: { filas } });

  it("dibuja una barra por fila visible con altura proporcional al conteo publicado", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10 }),
      fila({ claveId: 5, etiquetaClave: "5 · Sin cama", conteo: 5 }),
    ]);

    expect(html).toContain('aria-label="Solicitudes despachadas por clave de traslado en el período"');
    // Máximo = 10 → barra completa de 132 unidades; 5 → la mitad (66).
    expect(html).toContain('height="132"');
    expect(html).toContain('height="66"');
    expect((html.match(/<rect /g) ?? []).length).toBe(2);
  });

  it("publica la cifra de cada barra como texto tabular con la etiqueta de la clave", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10 }),
      fila({ claveId: 5, etiquetaClave: "5 · Sin cama", conteo: 5 }),
    ]);

    expect(html).toContain("tabular-nums");
    expect(html).toContain(">10<");
    expect(html).toContain(">5<");
    expect(html).toContain("4 · Traslado a otro centro");
    expect(html).toContain("5 · Sin cama");
  });

  it("no dibuja barra ni cifra para filas suprimidas por RNF-12 y lo dice en la leyenda", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10 }),
      fila({ claveId: 5, etiquetaClave: "5 · Histórica", estado: "suprimido_rnf12", conteo: null }),
    ]);

    expect((html.match(/<rect /g) ?? []).length).toBe(1);
    expect(html).toContain("Suprimido (RNF-12)");
  });

  it("marca filas sin datos en la leyenda sin inventar cifras", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10 }),
      fila({ claveId: 5, estado: "sin_datos", conteo: 0, p50Min: null, p90Min: null }),
    ]);

    expect((html.match(/<rect /g) ?? []).length).toBe(1);
    expect(html).toContain("Sin datos");
  });

  it("no renderiza gráfico cuando ninguna fila es visible", async () => {
    const html = await render([
      fila({ claveId: 4, estado: "sin_datos", conteo: 0, p50Min: null, p90Min: null }),
      fila({ claveId: 5, estado: "sin_datos", conteo: 0, p50Min: null, p90Min: null }),
    ]);

    expect(html).not.toContain("<svg");
    expect(html).not.toContain("<rect");
  });

  it("usa solo tokens y currentColor, sin hexadecimales", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10 }),
      fila({ claveId: 5, estado: "suprimido_rnf12", conteo: null }),
    ]);

    expect(html).toContain("var(--color-");
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
