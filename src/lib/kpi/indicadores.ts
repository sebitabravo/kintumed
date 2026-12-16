// Dominio puro: no importa Astro, Supabase ni el navegador (D-03).
import { MILESTONE_TYPES } from "@/db/enums";
import {
  UMBRAL_CELDA_BAJA,
  calcularPercentil,
  contarDiasHabiles,
  mesChileDeIso,
  suprimirCeldaBaja,
  type FiltrosIndicadores,
} from "./filtros";

export type CodigoKpi =
  | "KPI-P1"
  | "KPI-P2"
  | "KPI-P3"
  | "KPI-P4"
  | "KPI-P5"
  | "KPI-P6"
  | "KPI-S1"
  | "KPI-S2"
  | "KPI-S3"
  | "KPI-S4"
  | "KPI-S5"
  | "KPI-S6";

export type GrupoKpi = "proceso" | "servicio";
export type EstadoMedicionKpi = "medido" | "informativo" | "suprimido_rnf12" | "sin_datos" | "fuente_externa";

export type EventoKpi = {
  id: string;
  agregado: string;
  agregadoId: string;
  tipo: string;
  datos: Record<string, unknown> | null;
  origen: string;
  ocurridoEn: string;
  recibidoEn: string;
};

export type SolicitudKpi = {
  id: string;
  claveId: number;
  recibidaEn: string;
};

export type AtencionKpi = {
  id: string;
  solicitudId: string;
};

export type ClaveKpi = {
  id: number;
  codigo: string;
  descripcion: string;
  vigente?: boolean;
};

export type ExportacionKpi = {
  hasta: string;
  generadoEn: string;
};

export type DatosKpiEntrada = {
  claves: readonly ClaveKpi[];
  solicitudes: readonly SolicitudKpi[];
  atenciones: readonly AtencionKpi[];
  eventos: readonly EventoKpi[];
  exportaciones: readonly ExportacionKpi[];
  entregasAtencionIds?: readonly string[];
};

export type MetricaTendenciaKpi = {
  clave: string;
  valor: number;
  unidad: string;
  direccion: "mayor" | "menor";
  decimales?: number;
};

export type IndicadorKpi = {
  codigo: CodigoKpi;
  grupo: GrupoKpi;
  nombre: string;
  meta: string;
  formula: string;
  estado: EstadoMedicionKpi;
  valorTexto: string;
  detalle: string;
  muestra: number | null;
  cumpleMeta: boolean | null;
  metricasTendencia?: readonly MetricaTendenciaKpi[];
  tendenciaSuprimida?: boolean;
  desgloseParSuprimido?: boolean;
};

export type DesgloseDespachoClave = {
  claveId: number;
  etiquetaClave: string;
  estado: "visible" | "suprimido_rnf12" | "sin_datos";
  conteo: number | null;
  p50Min: number | null;
  p90Min: number | null;
};

export type ResumenIndicadores = {
  kpis: IndicadorKpi[];
  desgloseDespachoPorClave: DesgloseDespachoClave[];
  umbralRnf12: number;
};

const HITOS_COMPLETOS = MILESTONE_TYPES.map((h) => `hito_${h}`);
const FORMATO_DECIMAL = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const FORMATO_P95_DETALLE = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 5 });

const formatearPorcentaje = (valor: number): string => `${FORMATO_DECIMAL.format(valor)} %`;
const formatearNumero = (valor: number): string => FORMATO_DECIMAL.format(valor);

// Un par "X de N" con X o N-X entre 1 y 4 revela una celda bajo el umbral (RNF-12) por diferencia.
function puedeMostrarPar(parte: number, total: number): boolean {
  return [parte, total - parte].every((c) => c === 0 || c >= UMBRAL_CELDA_BAJA);
}

function extraerMotivo(evento: EventoKpi): boolean {
  const datos = evento.datos;
  if (!datos) return false;
  if (evento.tipo === "rechazar") {
    return (
      typeof datos.motivo_rechazo_id === "number" ||
      (typeof datos.motivo === "string" && datos.motivo.trim().length > 0)
    );
  }
  if (evento.tipo === "suspender") {
    return (
      typeof datos.motivo_suspension_id === "number" ||
      (typeof datos.motivo === "string" && datos.motivo.trim().length > 0)
    );
  }
  return false;
}

type MetaDescriptorKpi = {
  codigo: CodigoKpi;
  grupo: GrupoKpi;
  nombre: string;
  meta: string;
  formula: string;
};

function kpiSuprimidoRnf12(desc: MetaDescriptorKpi): IndicadorKpi {
  return {
    ...desc,
    estado: "suprimido_rnf12",
    valorTexto: "Suprimido (RNF-12)",
    detalle: `Muestra inferior al umbral de privacidad (${UMBRAL_CELDA_BAJA}).`,
    muestra: null,
    cumpleMeta: null,
  };
}

const META_P1: MetaDescriptorKpi = {
  codigo: "KPI-P1",
  grupo: "proceso",
  nombre: "Trazabilidad completa",
  meta: "≥ 95 % de los escenarios de evaluación",
  formula: "Atenciones cerradas con 9 hitos y receptor ÷ atenciones cerradas × 100",
};

const META_P4: MetaDescriptorKpi = {
  codigo: "KPI-P4",
  grupo: "proceso",
  nombre: "Suspensiones explicadas",
  meta: "100 % con motivo",
  formula: "Solicitudes rechazadas/suspendidas con motivo ÷ total × 100",
};

function calcularKpiP1(entrada: DatosKpiEntrada): IndicadorKpi {
  const atencionPorSolicitud = new Map(entrada.atenciones.map((a) => [a.solicitudId, a.id]));
  const entregasRegistradas = new Set(entrada.entregasAtencionIds ?? []);
  const hitosPorAtencion = new Map<string, Set<string>>();
  const entregaPorAtencion = new Set<string>();
  const cerradas = new Set<string>();

  for (const ev of entrada.eventos) {
    if (ev.agregado === "atencion") {
      if (ev.tipo.startsWith("hito_")) {
        const set = hitosPorAtencion.get(ev.agregadoId) ?? new Set<string>();
        set.add(ev.tipo);
        hitosPorAtencion.set(ev.agregadoId, set);
      }
      if (ev.tipo === "entrega") entregaPorAtencion.add(ev.agregadoId);
      if (ev.tipo === "cerrar_atencion" && ev.datos?.ruta !== "suspension") {
        cerradas.add(ev.agregadoId);
      }
    } else if (ev.agregado === "solicitud_traslado" && ev.tipo === "cerrar") {
      // Semilla histórica registra `cerrar` en solicitud_traslado; el flujo vivo emite `cerrar_atencion`.
      const aId = atencionPorSolicitud.get(ev.agregadoId);
      if (aId) cerradas.add(aId);
    }
  }

  const total = cerradas.size;
  if (total === 0) {
    return {
      ...META_P1,
      estado: "sin_datos",
      valorTexto: "Sin datos",
      detalle: "No hay atenciones cerradas en el período consultado.",
      muestra: 0,
      cumpleMeta: null,
    };
  }

  let completas = 0;
  for (const aId of cerradas) {
    const hitos = hitosPorAtencion.get(aId);
    const tieneNueveHitos = Boolean(hitos && HITOS_COMPLETOS.every((h) => hitos.has(h)));
    if (tieneNueveHitos && (entregaPorAtencion.has(aId) || entregasRegistradas.has(aId))) {
      completas += 1;
    }
  }

  const porcentaje = (completas / total) * 100;
  const celda = suprimirCeldaBaja(total, porcentaje);
  if (celda.estado === "suprimido_rnf12") return kpiSuprimidoRnf12(META_P1);

  const porcentajeRedondeado = Math.round(porcentaje * 10) / 10;
  const desgloseParSuprimido = !puedeMostrarPar(completas, total);
  return {
    ...META_P1,
    estado: "medido",
    valorTexto: formatearPorcentaje(porcentajeRedondeado),
    detalle: desgloseParSuprimido
      ? `${total} atenciones cerradas; el desglose con 9 hitos y receptor se omite por RNF-12.`
      : `${completas} de ${total} atenciones cerradas con 9 hitos y evento de receptor.`,
    muestra: total,
    cumpleMeta: porcentajeRedondeado >= 95,
    desgloseParSuprimido,
    tendenciaSuprimida: desgloseParSuprimido,
    metricasTendencia: desgloseParSuprimido
      ? []
      : [{ clave: "Valor", valor: porcentajeRedondeado, unidad: "pp", direccion: "mayor", decimales: 1 }],
  };
}

function calcularKpiP4(entrada: DatosKpiEntrada): IndicadorKpi {
  const excepciones = entrada.eventos.filter((e) => e.tipo === "rechazar" || e.tipo === "suspender");
  const total = excepciones.length;
  if (total === 0) {
    return {
      ...META_P4,
      estado: "sin_datos",
      valorTexto: "Sin datos",
      detalle: "Sin rechazos ni suspensiones registrados en el período.",
      muestra: 0,
      cumpleMeta: null,
    };
  }

  const conMotivo = excepciones.filter(extraerMotivo).length;
  const porcentaje = (conMotivo / total) * 100;
  const celda = suprimirCeldaBaja(total, porcentaje);
  if (celda.estado === "suprimido_rnf12") return kpiSuprimidoRnf12(META_P4);

  const desgloseParSuprimido = !puedeMostrarPar(conMotivo, total);
  return {
    ...META_P4,
    estado: "medido",
    valorTexto: formatearPorcentaje(porcentaje),
    detalle: desgloseParSuprimido
      ? `${total} rechazos o suspensiones; el desglose por motivo se omite por RNF-12.`
      : `${conMotivo} de ${total} eventos con motivo registrado.`,
    muestra: total,
    cumpleMeta: porcentaje === 100,
    desgloseParSuprimido,
    tendenciaSuprimida: desgloseParSuprimido,
    metricasTendencia: desgloseParSuprimido
      ? []
      : [{ clave: "Valor", valor: porcentaje, unidad: "pp", direccion: "mayor", decimales: 1 }],
  };
}

function calcularKpiP5(
  entrada: DatosKpiEntrada,
  filtros: FiltrosIndicadores,
): { indicador: IndicadorKpi; desglose: DesgloseDespachoClave[] } {
  const solicitudPorId = new Map(entrada.solicitudes.map((s) => [s.id, s]));
  const solicitudPorAtencion = new Map(entrada.atenciones.map((a) => [a.id, a.solicitudId]));
  const despachoPorSolicitud = new Map<string, { iso: string; ms: number }>();

  for (const ev of entrada.eventos) {
    if (ev.agregado === "atencion" && ev.tipo === "hito_despacho") {
      const sId = solicitudPorAtencion.get(ev.agregadoId);
      const ms = Date.parse(ev.ocurridoEn);
      if (!sId || !Number.isFinite(ms)) continue;
      const previo = despachoPorSolicitud.get(sId);
      if (!previo || ms < previo.ms) despachoPorSolicitud.set(sId, { iso: ev.ocurridoEn, ms });
    }
  }

  type MuestraDespacho = { claveId: number; minutos: number; mes: string };
  const muestras: MuestraDespacho[] = [];
  for (const [sId, despacho] of despachoPorSolicitud.entries()) {
    const sol = solicitudPorId.get(sId);
    if (!sol) continue;
    if (filtros.claveId && sol.claveId !== filtros.claveId) continue;
    const recibidaMs = Date.parse(sol.recibidaEn);
    if (!Number.isFinite(recibidaMs) || despacho.ms < recibidaMs) continue;
    muestras.push({
      claveId: sol.claveId,
      minutos: (despacho.ms - recibidaMs) / 60_000,
      mes: mesChileDeIso(sol.recibidaEn) ?? sol.recibidaEn.slice(0, 7),
    });
  }

  const clavesFiltradas = filtros.claveId
    ? entrada.claves.filter((c) => c.id === filtros.claveId)
    : entrada.claves;

  const desglose: DesgloseDespachoClave[] = clavesFiltradas.map((clave) => {
    const valores = muestras.filter((m) => m.claveId === clave.id).map((m) => m.minutos);
    const celda = suprimirCeldaBaja(valores.length, valores);
    if (celda.estado === "sin_datos") {
      return {
        claveId: clave.id,
        etiquetaClave: `${clave.codigo} · ${clave.descripcion}`,
        estado: "sin_datos",
        conteo: 0,
        p50Min: null,
        p90Min: null,
      };
    }
    if (celda.estado === "suprimido_rnf12") {
      return {
        claveId: clave.id,
        etiquetaClave: `${clave.codigo} · ${clave.descripcion}`,
        estado: "suprimido_rnf12",
        conteo: null,
        p50Min: null,
        p90Min: null,
      };
    }
    return {
      claveId: clave.id,
      etiquetaClave: `${clave.codigo} · ${clave.descripcion}`,
      estado: "visible",
      conteo: celda.conteo,
      p50Min: calcularPercentil(celda.valor, 50),
      p90Min: calcularPercentil(celda.valor, 90),
    };
  });

  if (muestras.length === 0) {
    return {
      indicador: {
        codigo: "KPI-P5",
        grupo: "proceso",
        nombre: "Tiempo de respuesta de despacho",
        meta: "Medición del 100 %; reducción ≥ 15 % del P90 vs. línea base del primer mes",
        formula: "P50 y P90 de (hito despacho − recibida_en) por clave",
        estado: "sin_datos",
        valorTexto: "Sin datos",
        detalle: "No hay despachos con hito registrado en el período.",
        muestra: 0,
        cumpleMeta: null,
      },
      desglose,
    };
  }

  if (muestras.length < UMBRAL_CELDA_BAJA) {
    return {
      indicador: {
        codigo: "KPI-P5",
        grupo: "proceso",
        nombre: "Tiempo de respuesta de despacho",
        meta: "Medición del 100 %; reducción ≥ 15 % del P90 vs. línea base del primer mes",
        formula: "P50 y P90 de (hito despacho − recibida_en) por clave",
        estado: "suprimido_rnf12",
        valorTexto: "Suprimido (RNF-12)",
        detalle: `Muestra inferior al umbral de privacidad (${UMBRAL_CELDA_BAJA}).`,
        muestra: null,
        cumpleMeta: null,
      },
      desglose,
    };
  }

  const todosMin = muestras.map((m) => m.minutos);
  const p50 = calcularPercentil(todosMin, 50)!;
  const p90 = calcularPercentil(todosMin, 90)!;
  const meses = [...new Set(muestras.map((m) => m.mes))].sort();

  let cumpleMeta: boolean | null = null;
  let detalleBase = "Solo un mes con datos: pendiente línea base comparativa.";
  if (meses.length >= 2) {
    const primerMes = meses[0]!;
    const ultimoMes = meses[meses.length - 1]!;
    const valoresBase = muestras.filter((m) => m.mes === primerMes).map((m) => m.minutos);
    const valoresActual = muestras.filter((m) => m.mes === ultimoMes).map((m) => m.minutos);
    if (valoresBase.length < UMBRAL_CELDA_BAJA || valoresActual.length < UMBRAL_CELDA_BAJA) {
      detalleBase = "Línea base mensual insuficiente (< 5 muestras).";
    } else {
      const p90Base = calcularPercentil(valoresBase, 90)!;
      const p90Actual = calcularPercentil(valoresActual, 90)!;
      const reduccionPct = p90Base > 0 ? ((p90Base - p90Actual) / p90Base) * 100 : 0;
      cumpleMeta = reduccionPct >= 15;
      detalleBase =
        `Base ${primerMes} P90 ${formatearNumero(p90Base)} min; ` +
        `último ${ultimoMes} P90 ${formatearNumero(p90Actual)} min ` +
        `(${formatearPorcentaje(reduccionPct)} reducción).`;
    }
  }

  const hayCeldaSuprimida = desglose.some((fila) => fila.estado === "suprimido_rnf12");
  return {
    indicador: {
      codigo: "KPI-P5",
      grupo: "proceso",
      nombre: "Tiempo de respuesta de despacho",
      meta: "Medición del 100 %; reducción ≥ 15 % del P90 vs. línea base del primer mes",
      formula: "P50 y P90 de (hito despacho − recibida_en) por clave",
      estado: "medido",
      valorTexto: `P50 ${formatearNumero(p50)} min · P90 ${formatearNumero(p90)} min`,
      detalle: hayCeldaSuprimida
        ? `Conteo total omitido por privacidad (RNF-12). ${detalleBase}`
        : `${muestras.length} despachos medidos. ${detalleBase}`,
      muestra: hayCeldaSuprimida ? null : muestras.length,
      cumpleMeta,
      tendenciaSuprimida: hayCeldaSuprimida,
      metricasTendencia: hayCeldaSuprimida
        ? []
        : [{ clave: "P90", valor: p90, unidad: "min", direccion: "menor", decimales: 1 }],
    },
    desglose,
  };
}

const META_P6: MetaDescriptorKpi = {
  codigo: "KPI-P6",
  grupo: "proceso",
  nombre: "Entrega del registro estadístico",
  meta: "≤ 1 día hábil desde el cierre del período",
  formula: "Días hábiles entre fin de período y exportacion_estadistica.generado_en",
};

const META_S4: MetaDescriptorKpi = {
  codigo: "KPI-S4",
  grupo: "servicio",
  nombre: "Sincronización sin pérdida",
  meta: "100 % sincronizados, 0 duplicados, ≤ 60 s tras reconectar",
  formula: "Duplicados y p95 de captura a servidor (recibido_en − ocurrido_en) en eventos PWA persistidos",
};

const NOTA_META_S4 =
  "La meta del Informe 2 (≤ 60 s tras reconectar) no es comparable: el sistema no registra un evento de reconexión.";

function calcularKpiP6(entrada: DatosKpiEntrada, filtros: FiltrosIndicadores): IndicadorKpi {
  const filtradas = entrada.exportaciones.filter(
    (ex) => (!filtros.desde || ex.hasta >= filtros.desde) && (!filtros.hasta || ex.hasta <= filtros.hasta),
  );
  if (filtradas.length === 0) {
    return {
      ...META_P6,
      estado: "sin_datos",
      valorTexto: "Sin datos",
      detalle: "Sin exportaciones registradas (depende de KIN-027).",
      muestra: 0,
      cumpleMeta: null,
    };
  }

  const dias = filtradas.map((ex) => contarDiasHabiles(ex.hasta, ex.generadoEn));
  const maxDias = Math.max(...dias);
  const celda = suprimirCeldaBaja(dias.length, maxDias);
  if (celda.estado === "suprimido_rnf12") return kpiSuprimidoRnf12(META_P6);

  return {
    ...META_P6,
    estado: "medido",
    valorTexto: maxDias === 1 ? "1 día hábil" : `${maxDias} días hábiles`,
    detalle:
      dias.length === 1
        ? "Máximo medido en 1 exportación registrada."
        : `Máximo medido en ${dias.length} exportaciones registradas.`,
    muestra: dias.length,
    cumpleMeta: maxDias <= 1,
    metricasTendencia: [
      { clave: "Valor", valor: maxDias, unidad: "días hábiles", direccion: "menor", decimales: 0 },
    ],
  };
}

function calcularKpiS4(entrada: DatosKpiEntrada): IndicadorKpi {
  const pwa = entrada.eventos.filter((e) => e.origen === "pwa");
  if (pwa.length === 0) {
    return {
      ...META_S4,
      estado: "informativo",
      valorTexto: "Sin datos",
      detalle: `No hay eventos PWA registrados en el período. ${NOTA_META_S4}`,
      muestra: 0,
      cumpleMeta: null,
    };
  }

  // Verificar umbral de eventos PWA antes de computar métricas o conteos de descarte.
  const celdaPwa = suprimirCeldaBaja(pwa.length, pwa);
  if (celdaPwa.estado === "suprimido_rnf12") return kpiSuprimidoRnf12(META_S4);

  const latenciasSeg: number[] = [];
  const clavesUnicasHito = new Set<string>();
  let duplicados = 0;
  let descartadasReloj = 0;

  for (const ev of pwa) {
    const oc = Date.parse(ev.ocurridoEn);
    const rec = Date.parse(ev.recibidoEn);
    if (Number.isFinite(oc) && Number.isFinite(rec) && rec >= oc) {
      latenciasSeg.push((rec - oc) / 1000);
    } else {
      descartadasReloj += 1;
    }
    if (ev.tipo.startsWith("hito_") || ev.tipo === "cerrar_atencion" || ev.tipo === "entrega") {
      const clave = `${ev.agregado}:${ev.agregadoId}:${ev.tipo}`;
      if (clavesUnicasHito.has(clave)) duplicados += 1;
      else clavesUnicasHito.add(clave);
    }
  }

  if (latenciasSeg.length === 0) {
    return {
      ...META_S4,
      estado: "informativo",
      valorTexto: "Sin datos",
      detalle:
        `Sin latencias válidas: ${descartadasReloj} evento(s) descartado(s) ` +
        `por reloj adelantado o fecha inválida. ${NOTA_META_S4}`,
      muestra: null,
      cumpleMeta: null,
    };
  }

  if (latenciasSeg.length < UMBRAL_CELDA_BAJA) return kpiSuprimidoRnf12(META_S4);

  const p95Seg = calcularPercentil(latenciasSeg, 95)!;
  const conteoDuplicados = duplicados > 0 && duplicados < UMBRAL_CELDA_BAJA ? `< ${UMBRAL_CELDA_BAJA}` : duplicados;
  const metricas = `${conteoDuplicados} duplicados, p95 ${FORMATO_P95_DETALLE.format(p95Seg)} s`;
  const notaDescartes =
    descartadasReloj >= UMBRAL_CELDA_BAJA
      ? ` (${descartadasReloj} descartadas por reloj adelantado)`
      : descartadasReloj > 0
        ? " (con descartes por reloj adelantado)"
        : "";
  return {
    ...META_S4,
    estado: "informativo",
    valorTexto: `p95 ${formatearNumero(p95Seg)} s · ${conteoDuplicados} dup.`,
    detalle:
      `${pwa.length} eventos PWA persistidos; p95 mide captura-a-servidor ` +
      `(recibido_en - ocurrido_en)${notaDescartes}. ${metricas}. ${NOTA_META_S4}`,
    muestra: pwa.length,
    cumpleMeta: null,
    metricasTendencia: [
      { clave: "p95", valor: p95Seg, unidad: "s", direccion: "menor", decimales: 1 },
      ...(duplicados === 0 || duplicados >= UMBRAL_CELDA_BAJA
        ? [{ clave: "duplicados", valor: duplicados, unidad: "dup.", direccion: "menor" as const, decimales: 0 }]
        : []),
    ],
  };
}

function kpiExterno(params: {
  codigo: CodigoKpi;
  grupo: GrupoKpi;
  nombre: string;
  meta: string;
  formula: string;
  detalle: string;
}): IndicadorKpi {
  return {
    ...params,
    estado: "fuente_externa",
    valorTexto: "Fuente externa",
    muestra: null,
    cumpleMeta: null,
  };
}

function filtrarEntradaPorClave(entrada: DatosKpiEntrada, claveId?: number): DatosKpiEntrada {
  if (!claveId) return entrada;
  const solicitudes = entrada.solicitudes.filter((s) => s.claveId === claveId);
  const solicitudIds = new Set(solicitudes.map((s) => s.id));
  const atenciones = entrada.atenciones.filter((a) => solicitudIds.has(a.solicitudId));
  const atencionIds = new Set(atenciones.map((a) => a.id));
  const eventos = entrada.eventos.filter((e) =>
    e.agregado === "atencion" ? atencionIds.has(e.agregadoId) : solicitudIds.has(e.agregadoId),
  );
  const entregasAtencionIds = entrada.entregasAtencionIds?.filter((id) => atencionIds.has(id));
  return { ...entrada, solicitudes, atenciones, eventos, entregasAtencionIds };
}

export function calcularKpis(
  entrada: DatosKpiEntrada,
  filtros: FiltrosIndicadores,
): ResumenIndicadores {
  const filtrada = filtrarEntradaPorClave(entrada, filtros.claveId);
  const p1 = calcularKpiP1(filtrada);
  const p2 = kpiExterno({
    codigo: "KPI-P2",
    grupo: "proceso",
    nombre: "Tiempo de reconstrucción",
    meta: "≤ 2 min con Kintumed; reducción ≥ 50 % vs. papel",
    formula: "Mediana por participante en sesión de F6",
    detalle: "Se mide en sesión de evaluación F6 (KIN-036), fuera de la tabla evento.",
  });
  const p3 = kpiExterno({
    codigo: "KPI-P3",
    grupo: "proceso",
    nombre: "Redigitación por traslado",
    meta: "0 campos redigitados",
    formula: "Campos compartidos no autocompletados entre solicitud, FAT y exportación",
    detalle: "Invariante de autocompletado entre solicitud y FAT (KIN-015) y exportación (KIN-027).",
  });
  const p4 = calcularKpiP4(filtrada);
  const p5 = calcularKpiP5(filtrada, filtros);
  const p6 = calcularKpiP6(filtrada, filtros);
  const s1 = kpiExterno({
    codigo: "KPI-S1",
    grupo: "servicio",
    nombre: "Disponibilidad del servicio",
    meta: "≥ 99,0 % mensual en piloto gratuito; ≥ 99,5 % con planes Pro",
    formula: "(minutos del mes − no disponibles) ÷ minutos del mes × 100; monitor cada 5 min",
    detalle: "Se mide mediante monitor externo de /api/health (KIN-030).",
  });
  const s2 = kpiExterno({
    codigo: "KPI-S2",
    grupo: "servicio",
    nombre: "Tiempo de respuesta",
    meta: "p95 < 2 s (RNF-08)",
    formula: "Percentil 95 con conjunto de 200 solicitudes; k6 y logs",
    detalle: "Se mide en pruebas de carga k6 y logs de servidor (KIN-031).",
  });
  const s3 = kpiExterno({
    codigo: "KPI-S3",
    grupo: "servicio",
    nombre: "Frescura de la bandeja",
    meta: "≤ 5 s con Realtime; nunca más de 60 s",
    formula: "p95 de (visualización − recibido_en)",
    detalle: "La visualización en cliente de Realtime no persiste eventos en BD (KIN-011).",
  });
  const s4 = calcularKpiS4(filtrada);
  const s5 = kpiExterno({
    codigo: "KPI-S5",
    grupo: "servicio",
    nombre: "Usabilidad percibida",
    meta: "SUS ≥ 68 por participante; tarea completada ≥ 80 %",
    formula: "SUS (Brooke) + observación estructurada; n = 3 a 5, sin afirmar tendencias",
    detalle: "Se levanta en sesión de usabilidad F6 (KIN-036), excluido de evento.",
  });
  const s6 = kpiExterno({
    codigo: "KPI-S6",
    grupo: "servicio",
    nombre: "Calidad del código",
    meta: "0 defectos S1 abiertos; cobertura de dominio ≥ 80 %",
    formula: "Defectos críticos al cierre de iteración; cobertura Vitest",
    detalle: "Se verifica en CI mediante Vitest y seguimiento de defectos (KIN-013).",
  });

  return {
    kpis: [p1, p2, p3, p4, p5.indicador, p6, s1, s2, s3, s4, s5, s6],
    desgloseDespachoPorClave: p5.desglose,
    umbralRnf12: UMBRAL_CELDA_BAJA,
  };
}
