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

  it("dibuja una barra horizontal por fila visible con ancho proporcional al conteo publicado", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10 }),
      fila({ claveId: 5, etiquetaClave: "5 · Sin cama", conteo: 5 }),
    ]);

    expect(html).toContain('aria-label="Solicitudes despachadas por clave de traslado en el período"');
    // Máximo = 10 → barra completa de 330 unidades; 5 → la mitad (165).
    expect(html).toContain('width="330"');
    expect(html).toContain('width="165"');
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
    expect(html).toContain("Oculto por privacidad");
  });

  it("marca filas sin datos en la leyenda sin inventar cifras", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10 }),
      fila({ claveId: 5, estado: "sin_datos", conteo: 0, p50Min: null, p90Min: null }),
    ]);

    expect((html.match(/<rect /g) ?? []).length).toBe(1);
    expect(html).toContain("Sin datos");
  });

  it("escala el viewBox verticalmente para 10+ claves sin solapar barras ni etiquetas", async () => {
    const claves = Array.from({ length: 11 }, (_, i) =>
      i < 7
        ? fila({ claveId: i + 1, etiquetaClave: `${i + 1} · Clave sintética ${i + 1}`, conteo: (i + 1) * 3 })
        : fila({
            claveId: i + 1,
            etiquetaClave: `${i + 1} · Clave suprimida ${i + 1}`,
            estado: "suprimido_rnf12",
            conteo: null,
          }),
    );
    const html = await render(claves);

    const caja = html.match(/viewBox="0 0 (\d+) (\d+)"/);
    expect(caja).not.toBeNull();
    const alto = Number(caja?.[2]);
    const rectsY = [...html.matchAll(/<rect[^>]*\sy="(\d+(?:\.\d+)?)"/g)].map((m) => Number(m[1]));
    expect(rectsY).toHaveLength(7);
    for (let i = 1; i < rectsY.length; i += 1) {
      // Cada fila ocupa 34 unidades y la barra mide 20: nunca se tocan ni superponen.
      expect(rectsY[i]! - rectsY[i - 1]!).toBeGreaterThanOrEqual(24);
    }
    const ys = [...html.matchAll(/<text[^>]*\sy="(\d+(?:\.\d+)?)"/g)].map((m) => Number(m[1]));
    for (const y of ys) {
      expect(y + 3).toBeLessThanOrEqual(alto);
    }
  });

  it("ordena las claves visibles de mayor a menor conteo y deja los estados sin cifra al final", async () => {
    const html = await render([
      fila({ claveId: 11, etiquetaClave: "11 · Domicilio a control", estado: "sin_datos", conteo: 0, p50Min: null, p90Min: null }),
      fila({ claveId: 5, etiquetaClave: "5 · Sin cama", conteo: 5 }),
      fila({ claveId: 4, etiquetaClave: "4 · Traslado a otro centro", conteo: 10 }),
    ]);

    expect(html.indexOf(">10<")).toBeLessThan(html.indexOf(">5<"));
    expect(html.indexOf(">5<")).toBeLessThan(html.indexOf(">Sin datos<"));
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

  it("dibuja grilla de referencia, marcas de escala y latencia P50/P90 redondeada solo para filas visibles", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10, p50Min: 18, p90Min: 626.2628999999996 }),
      fila({ claveId: 5, estado: "suprimido_rnf12", conteo: null, p50Min: 11, p90Min: 22 }),
    ]);

    expect(html).toContain('stroke-dasharray="3 3"');
    expect(html).toContain("P50 18 min · P90 626,3 min");
    expect(html).not.toContain("626.2628");
    expect(html).not.toContain("P50 11 min");
  });
});
