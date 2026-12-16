// Usa exclusivamente `locals.supabase` (anon + RLS, nunca service_role) y pagina en lotes
// de 1000 filas para evitar el límite por defecto de PostgREST.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FiltrosIndicadores } from "@/lib/kpi/filtros";
import { finDiaChile, inicioDiaChile } from "@/lib/solicitud/bandeja";
import type {
  AtencionKpi,
  ClaveKpi,
  DatosKpiEntrada,
  EventoKpi,
  ExportacionKpi,
  SolicitudKpi,
} from "@/lib/kpi/indicadores";

export type ResultadoCargaKpi = { ok: true; datos: DatosKpiEntrada } | { ok: false; limite?: true };

const TAMANO_LOTE = 1000;
export type OpcionesCargaKpi = { tamanoLote?: number; maxFilas?: number; claves?: ClaveKpi[] };
const TAMANO_LOTE_IN = 150;
const MAX_FILAS_KPI = 50_000;
class PresupuestoFilasAgotado extends Error {}
type ConsumirFilas = (cantidad: number) => void;
type Registro = Record<string, unknown>;

const comoRegistro = (fila: unknown): Registro =>
  fila !== null && typeof fila === "object" ? (fila as Registro) : {};

function enLotes<T>(items: readonly T[], tamano = TAMANO_LOTE_IN): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < items.length; i += tamano) {
    lotes.push(items.slice(i, i + tamano));
  }
  return lotes;
}

async function leerPaginado(
  construir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>,
  tamanoLote: number,
  consumir: ConsumirFilas,
): Promise<Registro[] | null> {
  const acumulado: Registro[] = [];
  for (let inicio = 0; ; inicio += tamanoLote) {
    const { data, error } = await construir(inicio, inicio + tamanoLote - 1);
    if (error || !Array.isArray(data)) return null;
    consumir(data.length);
    for (const fila of data) acumulado.push(comoRegistro(fila));
    if (data.length < tamanoLote) break;
  }
  return acumulado;
}

async function leerPorLotes(
  construir: (lote: string[], desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>,
  ids: readonly string[],
  tamanoLote: number,
  consumir: ConsumirFilas,
): Promise<Registro[] | null> {
  const acumulado: Registro[] = [];
  for (const lote of enLotes(ids)) {
    const filas = await leerPaginado((desde, hasta) => construir(lote, desde, hasta), tamanoLote, consumir);
    if (filas === null) return null;
    acumulado.push(...filas);
  }
  return acumulado;
}

async function leerEventosDeLote(
  supabase: SupabaseClient,
  tamanoLote: number,
  consumir: ConsumirFilas,
  loteIds?: readonly string[],
): Promise<Registro[] | null> {
  const acumulado: Registro[] = [];
  let ultimoOc: string | null = null;
  let ultimoId: string | null = null;

  for (;;) {
    let q = supabase
      .from("evento")
      .select("id, agregado, agregado_id, tipo, datos, origen, ocurrido_en, recibido_en")
      .order("ocurrido_en", { ascending: true })
      .order("id", { ascending: true })
      .limit(tamanoLote);
    if (loteIds) q = q.in("agregado_id", [...loteIds]);
    if (ultimoOc && ultimoId) {
      // Comillas dobles evitan que PostgREST rompa el filtro `.or()` con los `:` de ISO-8601.
      q = q.or(`ocurrido_en.gt."${ultimoOc}",and(ocurrido_en.eq."${ultimoOc}",id.gt.${ultimoId})`);
    }
    const { data, error } = await q;
    if (error || !Array.isArray(data)) return null;
    consumir(data.length);
    for (const fila of data) acumulado.push(comoRegistro(fila));
    if (data.length < tamanoLote) break;
    const ultima = comoRegistro(data[data.length - 1]);
    if (typeof ultima.ocurrido_en !== "string" || typeof ultima.id !== "string") break;
    ultimoOc = ultima.ocurrido_en;
    ultimoId = ultima.id;
  }
  return acumulado;
}

async function leerEventosPaginado(
  supabase: SupabaseClient,
  tamanoLote: number,
  consumir: ConsumirFilas,
  agregadoIds?: readonly string[],
): Promise<Registro[] | null> {
  if (!agregadoIds) return leerEventosDeLote(supabase, tamanoLote, consumir);
  const acumulado: Registro[] = [];
  for (const lote of enLotes(agregadoIds)) {
    const filas = await leerEventosDeLote(supabase, tamanoLote, consumir, lote);
    if (filas === null) return null;
    acumulado.push(...filas);
  }
  return acumulado;
}

export async function cargarClavesKpi(supabase: SupabaseClient): Promise<ClaveKpi[] | null> {
  const { data, error } = await supabase
    .from("clave_traslado")
    .select("id, descripcion, vigente")
    .order("id", { ascending: true });
  if (error || !Array.isArray(data)) return null;

  return data
    .map(comoRegistro)
    .filter((r) => Number.isInteger(Number(r.id)) && typeof r.descripcion === "string")
    .map((r) => ({
      id: Number(r.id),
      codigo: String(r.id),
      descripcion: String(r.descripcion),
      vigente: r.vigente !== false,
    }));
}

export async function cargarDatosKpi(
  supabase: SupabaseClient,
  filtros: FiltrosIndicadores,
  opciones: OpcionesCargaKpi = {},
): Promise<ResultadoCargaKpi> {
  let restantes = opciones.maxFilas ?? MAX_FILAS_KPI;
  const consumir: ConsumirFilas = (cantidad) => {
    restantes -= cantidad;
    if (restantes < 0) throw new PresupuestoFilasAgotado();
  };
  try {
    return await leerDatosKpi(supabase, filtros, opciones, consumir);
  } catch (error) {
    if (error instanceof PresupuestoFilasAgotado) return { ok: false, limite: true };
    throw error;
  }
}

async function leerDatosKpi(
  supabase: SupabaseClient,
  filtros: FiltrosIndicadores,
  { tamanoLote = TAMANO_LOTE, claves: clavesCargadas }: OpcionesCargaKpi,
  consumir: ConsumirFilas,
): Promise<ResultadoCargaKpi> {
  const [claves, solicitudesRaw] = await Promise.all([
    clavesCargadas ? Promise.resolve(clavesCargadas) : cargarClavesKpi(supabase),
    leerPaginado((desde, hasta) => {
      let q = supabase
        .from("solicitud_traslado")
        .select("id, clave_id, recibida_en")
        .order("recibida_en", { ascending: true })
        .order("id", { ascending: true });
      if (filtros.desde) q = q.gte("recibida_en", inicioDiaChile(filtros.desde));
      if (filtros.hasta) q = q.lt("recibida_en", finDiaChile(filtros.hasta));
      if (filtros.claveId) q = q.eq("clave_id", filtros.claveId);
      return q.range(desde, hasta);
    }, tamanoLote, consumir),
  ]);
  if (claves === null || solicitudesRaw === null) return { ok: false };

  const solicitudes: SolicitudKpi[] = solicitudesRaw
    .filter(
      (r) =>
        typeof r.id === "string" &&
        Number.isInteger(Number(r.clave_id)) &&
        typeof r.recibida_en === "string",
    )
    .map((r) => ({ id: String(r.id), claveId: Number(r.clave_id), recibidaEn: String(r.recibida_en) }));

  const hayFiltroSolicitud = Boolean(filtros.desde || filtros.hasta || filtros.claveId);
  const solicitudIds = solicitudes.map((s) => s.id);
  const leerExportaciones = () =>
    leerPaginado((desde, hasta) => {
      let q = supabase
        .from("exportacion_estadistica")
        .select("hasta, generado_en")
        .order("generado_en", { ascending: true })
        .order("id", { ascending: true });
      if (filtros.desde) q = q.gte("hasta", filtros.desde);
      if (filtros.hasta) q = q.lte("hasta", filtros.hasta);
      return q.range(desde, hasta);
    }, tamanoLote, consumir);

  let atencionesRaw: Registro[] | null = [];
  let eventosRaw: Registro[] | null = [];
  let entregasRaw: Registro[] | null = [];
  let exportacionesRaw: Registro[] | null;

  if (hayFiltroSolicitud) {
    if (solicitudIds.length > 0) {
      atencionesRaw = await leerPorLotes(
        (lote, desde, hasta) =>
          supabase
            .from("atencion_traslado")
            .select("id, solicitud_id")
            .in("solicitud_id", lote)
            .order("id", { ascending: true })
            .range(desde, hasta),
        solicitudIds,
        tamanoLote,
        consumir,
      );
      if (atencionesRaw === null) return { ok: false };

      const atencionIds = atencionesRaw
        .filter((r) => typeof r.id === "string" && typeof r.solicitud_id === "string")
        .map((r) => String(r.id));

      [eventosRaw, entregasRaw, exportacionesRaw] = await Promise.all([
        leerEventosPaginado(supabase, tamanoLote, consumir, [...solicitudIds, ...atencionIds]),
        atencionIds.length > 0
          ? leerPorLotes(
              (lote, desde, hasta) =>
                supabase
                  .from("entrega_paciente")
                  .select("atencion_id")
                  .in("atencion_id", lote)
                  .order("id", { ascending: true })
                  .range(desde, hasta),
              atencionIds,
              tamanoLote,
              consumir,
            )
          : Promise.resolve([]),
        leerExportaciones(),
      ]);
      if (eventosRaw === null || entregasRaw === null || exportacionesRaw === null) return { ok: false };
    } else {
      exportacionesRaw = await leerExportaciones();
      if (exportacionesRaw === null) return { ok: false };
    }
  } else {
    [atencionesRaw, eventosRaw] = await Promise.all([
      leerPaginado((desde, hasta) =>
        supabase
          .from("atencion_traslado")
          .select("id, solicitud_id")
          .order("id", { ascending: true })
          .range(desde, hasta),
        tamanoLote,
        consumir,
      ),
      leerEventosPaginado(supabase, tamanoLote, consumir),
    ]);
    if (atencionesRaw === null || eventosRaw === null) return { ok: false };

    [entregasRaw, exportacionesRaw] = await Promise.all([
      leerPaginado((desde, hasta) =>
        supabase
          .from("entrega_paciente")
          .select("atencion_id")
          .order("id", { ascending: true })
          .range(desde, hasta),
        tamanoLote,
        consumir,
      ),
      leerExportaciones(),
    ]);
    if (entregasRaw === null || exportacionesRaw === null) return { ok: false };
  }

  const atenciones: AtencionKpi[] = atencionesRaw
    .filter((r) => typeof r.id === "string" && typeof r.solicitud_id === "string")
    .map((r) => ({ id: String(r.id), solicitudId: String(r.solicitud_id) }));

  const eventos: EventoKpi[] = eventosRaw
    .filter(
      (r) =>
        typeof r.id === "string" &&
        typeof r.agregado === "string" &&
        typeof r.agregado_id === "string" &&
        typeof r.tipo === "string" &&
        typeof r.origen === "string" &&
        typeof r.ocurrido_en === "string" &&
        typeof r.recibido_en === "string",
    )
    .map((r) => ({
      id: String(r.id),
      agregado: String(r.agregado),
      agregadoId: String(r.agregado_id),
      tipo: String(r.tipo),
      datos:
        r.datos !== null && typeof r.datos === "object" && !Array.isArray(r.datos)
          ? (r.datos as Record<string, unknown>)
          : null,
      origen: String(r.origen),
      ocurridoEn: String(r.ocurrido_en),
      recibidoEn: String(r.recibido_en),
    }));

  const exportaciones: ExportacionKpi[] = exportacionesRaw
    .filter((r) => typeof r.hasta === "string" && typeof r.generado_en === "string")
    .map((r) => ({ hasta: String(r.hasta), generadoEn: String(r.generado_en) }));

  const entregasAtencionIds: string[] = entregasRaw
    .filter((r) => typeof r.atencion_id === "string")
    .map((r) => String(r.atencion_id));

  return {
    ok: true,
    datos: { claves, solicitudes, atenciones, eventos, exportaciones, entregasAtencionIds },
  };
}
