import type { CodigoKpi, IndicadorKpi, ResumenIndicadores } from "./indicadores";

export type EstadoTendenciaKpi =
  | "mejora"
  | "empeora"
  | "mixta"
  | "sin_cambio"
  | "sin_datos"
  | "suprimida"
  | "fuente_externa";

export type TendenciaKpi = {
  estado: EstadoTendenciaKpi;
  texto: string;
};

const MENSAJES_SIN_DATOS: Record<"sin_datos" | "suprimida" | "fuente_externa", TendenciaKpi> = {
  sin_datos: { estado: "sin_datos", texto: "Sin datos comparables entre períodos." },
  suprimida: { estado: "suprimida", texto: "Tendencia oculta por privacidad." },
  fuente_externa: { estado: "fuente_externa", texto: "Sin tendencia: se mide fuera de la aplicación." },
};

function estadoSinComparacion(actual: IndicadorKpi, anterior: IndicadorKpi): TendenciaKpi | null {
  if (actual.estado === "fuente_externa" || anterior.estado === "fuente_externa") {
    return MENSAJES_SIN_DATOS.fuente_externa;
  }
  if (
    actual.estado === "suprimido_rnf12" ||
    anterior.estado === "suprimido_rnf12" ||
    actual.tendenciaSuprimida ||
    anterior.tendenciaSuprimida
  ) {
    return MENSAJES_SIN_DATOS.suprimida;
  }
  if (actual.estado === "sin_datos" || anterior.estado === "sin_datos") {
    return MENSAJES_SIN_DATOS.sin_datos;
  }
  return null;
}

const formatearDelta = (valor: number, decimales: number): string => {
  if (valor === 0) return "0";
  const signo = valor > 0 ? "+" : "−";
  const numero = new Intl.NumberFormat("es-CL", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(Math.abs(valor));
  return `${signo}${numero}`;
};

export function calcularTendencias(
  actual: ResumenIndicadores,
  anterior: ResumenIndicadores,
): Record<CodigoKpi, TendenciaKpi> {
  const kpisAnteriores = new Map(anterior.kpis.map((kpi) => [kpi.codigo, kpi]));
  const tendencias = {} as Record<CodigoKpi, TendenciaKpi>;

  for (const kpi of actual.kpis) {
    const previo = kpisAnteriores.get(kpi.codigo);
    if (!previo) {
      tendencias[kpi.codigo] = MENSAJES_SIN_DATOS.sin_datos;
      continue;
    }

    const sinComparacion = estadoSinComparacion(kpi, previo);
    if (sinComparacion) {
      tendencias[kpi.codigo] = sinComparacion;
      continue;
    }

    const metricasAnteriores = new Map((previo.metricasTendencia ?? []).map((metrica) => [metrica.clave, metrica]));
    const comparables = (kpi.metricasTendencia ?? [])
      .map((metrica) => ({ actual: metrica, anterior: metricasAnteriores.get(metrica.clave) }))
      .filter((item) => item.anterior && Number.isFinite(item.actual.valor) && Number.isFinite(item.anterior.valor));

    if (comparables.length === 0) {
      tendencias[kpi.codigo] = MENSAJES_SIN_DATOS.sin_datos;
      continue;
    }

    const resultados = comparables.map(({ actual: metrica, anterior: metricaAnterior }) => {
      const decimales = metrica.decimales ?? 1;
      const escala = 10 ** decimales;
      const delta = Math.round((metrica.valor - metricaAnterior!.valor) * escala) / escala;
      const direccion = delta === 0 ? "sin_cambio" :
        (delta > 0) === (metrica.direccion === "mayor") ? "mejora" : "empeora";
      return {
        estado: direccion,
        texto: `${metrica.clave} ${formatearDelta(delta, decimales)} ${metrica.unidad}`,
      } as const;
    });

    const estados = new Set(resultados.map((resultado) => resultado.estado));
    const estado: EstadoTendenciaKpi =
      estados.has("mejora") && estados.has("empeora")
        ? "mixta"
        : estados.has("empeora")
          ? "empeora"
          : estados.has("mejora")
            ? "mejora"
            : "sin_cambio";
    const etiqueta = {
      mejora: "Mejora",
      empeora: "Empeora",
      mixta: "Tendencia mixta",
      sin_cambio: "Sin cambio",
    }[estado];
    const cambios = resultados
      .filter((resultado) => resultado.estado !== "sin_cambio")
      .map((resultado) => resultado.texto);

    tendencias[kpi.codigo] = {
      estado,
      texto: cambios.length === 0 ? "Sin cambio frente al período anterior." : `${etiqueta} · ${cambios.join("; ")}.`,
    };
  }

  return tendencias;
}
