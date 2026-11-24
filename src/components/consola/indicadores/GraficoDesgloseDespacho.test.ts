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

  it("reserva espacio en el viewBox para las etiquetas del eje X sin recortar ninguna etiqueta", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10 }),
      fila({
        claveId: 11,
        etiquetaClave: "11 · Domicilio a control hospitalario o procedimiento hospital",
        estado: "sin_datos",
        conteo: 0,
        p50Min: null,
        p90Min: null,
      }),
    ]);

    const caja = html.match(/viewBox="0 0 (\d+) (\d+)"/);
    expect(caja).not.toBeNull();
    const alto = Number(caja?.[2]);
    const ys = [...html.matchAll(/<text[^>]*\sy="(\d+)"/g)].map((m) => Number(m[1]));
    expect(ys.length).toBeGreaterThan(0);
    // El descensor de una etiqueta a font-size 12 baja ~3 unidades de su baseline: nada puede
    // rebasar el borde inferior del viewBox, donde quedaba recortado contra la leyenda.
    for (const y of ys) {
      expect(y + 3).toBeLessThanOrEqual(alto);
    }
  });

  it("ubica la marca «Sin datos» sobre la línea base y el eje X debajo de ella, sin superponerse", async () => {
    const html = await render([
      fila({ claveId: 4, conteo: 10 }),
      fila({ claveId: 11, etiquetaClave: "11 · Domicilio a control", estado: "sin_datos", conteo: 0, p50Min: null, p90Min: null }),
    ]);

    const sinon = html.match(/<text[^>]*\sy="(\d+)"[^>]*>Sin datos</);
    expect(sinon).not.toBeNull();
    const sinDatosY = Number(sinon?.[1]);
    const ejeY = Number(html.match(/y="(\d+)"[^>]*>11</)?.[1]);
    // La marca queda por encima de la línea base (150) y las etiquetas del eje por debajo,
    // con aire real: más de 8 unidades por debajo de la base del eje.
    expect(sinDatosY + 3).toBeLessThanOrEqual(150);
    expect(ejeY).toBeGreaterThan(158);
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
