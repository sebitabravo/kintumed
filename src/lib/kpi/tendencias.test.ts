import { describe, expect, it } from "vitest";
import type { IndicadorKpi, ResumenIndicadores } from "./indicadores";
import { calcularTendencias } from "./tendencias";
import { calcularPeriodosComparables } from "./filtros";

const resumen = (...kpis: IndicadorKpi[]): ResumenIndicadores => ({
  kpis,
  desgloseDespachoPorClave: [],
  umbralRnf12: 5,
});

const indicador = (
  codigo: IndicadorKpi["codigo"],
  estado: IndicadorKpi["estado"],
  metricasTendencia?: IndicadorKpi["metricasTendencia"],
  tendenciaSuprimida = false,
): IndicadorKpi => ({
  codigo,
  grupo: codigo.startsWith("KPI-P") ? "proceso" : "servicio",
  nombre: codigo,
  meta: "Meta de prueba",
  formula: "Fórmula de prueba",
  estado,
  valorTexto: "Valor de prueba",
  detalle: "Detalle de prueba",
  muestra: estado === "medido" ? 10 : null,
  cumpleMeta: null,
  metricasTendencia,
  ...(tendenciaSuprimida ? { tendenciaSuprimida: true } : {}),
});

describe("períodos comparables de indicadores", () => {
  it("usa los últimos 30 días y el bloque inmediatamente anterior si no se filtra fecha", () => {
    expect(calcularPeriodosComparables({}, "2026-12-06")).toEqual({
      actual: { desde: "2026-11-07", hasta: "2026-12-06" },
      anterior: { desde: "2026-10-08", hasta: "2026-11-06" },
    });
  });

  it("compara rangos de igual duración y conserva la clave seleccionada", () => {
    expect(
      calcularPeriodosComparables(
        { desde: "2026-10-01", hasta: "2026-10-07", claveId: 4 },
        "2026-12-06",
      ),
    ).toEqual({
      actual: { desde: "2026-10-01", hasta: "2026-10-07", claveId: 4 },
      anterior: { desde: "2026-09-24", hasta: "2026-09-30", claveId: 4 },
    });
  });
});

describe("tendencias de indicadores", () => {
  it("marca como mejora el aumento de un porcentaje y compara solo métricas visibles en ambos períodos", () => {
    const actual = resumen(
      indicador("KPI-P1", "medido", [{ clave: "Valor", valor: 95, unidad: "pp", direccion: "mayor" }]),
      indicador("KPI-S4", "informativo", [
        { clave: "p95", valor: 12, unidad: "s", direccion: "menor" },
        { clave: "duplicados", valor: 0, unidad: "dup.", direccion: "menor", decimales: 0 },
      ]),
    );
    const anterior = resumen(
      indicador("KPI-P1", "medido", [{ clave: "Valor", valor: 90, unidad: "pp", direccion: "mayor" }]),
      indicador("KPI-S4", "informativo", [
        { clave: "p95", valor: 15, unidad: "s", direccion: "menor" },
        // 1–4 duplicados están suprimidos por RNF-12 en este período.
      ]),
    );

    const tendencias = calcularTendencias(actual, anterior);

    expect(tendencias["KPI-P1"]).toMatchObject({ estado: "mejora" });
    expect(tendencias["KPI-P1"]?.texto).toContain("+5,0 pp");
    expect(tendencias["KPI-S4"]).toMatchObject({ estado: "mejora" });
    expect(tendencias["KPI-S4"]?.texto).toContain("p95");
    expect(tendencias["KPI-S4"]?.texto).not.toContain("duplicados");
  });

  it("respeta la dirección de KPI-P5: menos minutos es mejor", () => {
    const tendencias = calcularTendencias(
      resumen(
        indicador("KPI-P5", "medido", [
          { clave: "P90", valor: 20, unidad: "min", direccion: "menor" },
        ]),
      ),
      resumen(
        indicador("KPI-P5", "medido", [
          { clave: "P90", valor: 25, unidad: "min", direccion: "menor" },
        ]),
      ),
    );

    expect(tendencias["KPI-P5"]).toMatchObject({ estado: "mejora" });
    expect(tendencias["KPI-P5"]?.texto).toContain("−5,0 min");
  });

  it("no deriva tendencia de fuentes externas, celdas suprimidas o períodos sin datos", () => {
    const tendencias = calcularTendencias(
      resumen(
        indicador("KPI-P2", "fuente_externa"),
        indicador("KPI-P4", "suprimido_rnf12"),
        indicador("KPI-P6", "medido", [
          { clave: "Valor", valor: 1, unidad: "días hábiles", direccion: "menor", decimales: 0 },
        ]),
      ),
      resumen(
        indicador("KPI-P2", "fuente_externa"),
        indicador("KPI-P4", "medido", [
          { clave: "Valor", valor: 100, unidad: "pp", direccion: "mayor" },
        ]),
        indicador("KPI-P6", "sin_datos"),
      ),
    );

    expect(tendencias["KPI-P2"]?.estado).toBe("fuente_externa");
    expect(tendencias["KPI-P4"]?.estado).toBe("suprimida");
    expect(tendencias["KPI-P6"]?.estado).toBe("sin_datos");
  });

  it("suprime la tendencia cuando la proporción revela una celda inferior a cinco", () => {
    const tendencias = calcularTendencias(
      resumen(
        indicador(
          "KPI-P1",
          "medido",
          [{ clave: "Valor", valor: 20, unidad: "pp", direccion: "mayor" }],
          true,
        ),
      ),
      resumen(
        indicador("KPI-P1", "medido", [{ clave: "Valor", valor: 0, unidad: "pp", direccion: "mayor" }]),
      ),
    );

    expect(tendencias["KPI-P1"]?.estado).toBe("suprimida");
    expect(tendencias["KPI-P1"]?.texto).toContain("privacidad");
  });
});
