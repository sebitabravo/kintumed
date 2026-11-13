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

export type ResultadoCargaKpi = { ok: true; datos: DatosKpiEntrada } | { ok: false };

const TAMANO_LOTE = 1000;
type Registro = Record<string, unknown>;

const comoRegistro = (fila: unknown): Registro =>
  fila !== null && typeof fila === "object" ? (fila as Registro) : {};

async function leerPaginado(
  construir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Registro[] | null> {
  const acumulado: Registro[] = [];
  for (let inicio = 0; ; inicio += TAMANO_LOTE) {
    const { data, error } = await construir(inicio, inicio + TAMANO_LOTE - 1);
    if (error || !Array.isArray(data)) return null;
    for (const fila of data) acumulado.push(comoRegistro(fila));
    if (data.length < TAMANO_LOTE) break;
  }
  return acumulado;
}

export async function cargarDatosKpi(
  supabase: SupabaseClient,
  filtros: FiltrosIndicadores,
): Promise<ResultadoCargaKpi> {
  const clavesResp = await supabase
    .from("clave_traslado")
    .select("id, codigo, descripcion")
    .order("id", { ascending: true });
  if (clavesResp.error || !Array.isArray(clavesResp.data)) return { ok: false };

  const claves: ClaveKpi[] = clavesResp.data
    .map(comoRegistro)
    .filter(
      (r) =>
        Number.isInteger(Number(r.id)) &&
        typeof r.codigo === "string" &&
        typeof r.descripcion === "string",
    )
    .map((r) => ({ id: Number(r.id), codigo: String(r.codigo), descripcion: String(r.descripcion) }));

  const solicitudesRaw = await leerPaginado((desde, hasta) => {
    let q = supabase
      .from("solicitud_traslado")
      .select("id, clave_id, recibida_en")
      .order("recibida_en", { ascending: true })
      .order("id", { ascending: true });
    if (filtros.desde) q = q.gte("recibida_en", inicioDiaChile(filtros.desde));
    if (filtros.hasta) q = q.lt("recibida_en", finDiaChile(filtros.hasta));
    if (filtros.claveId) q = q.eq("clave_id", filtros.claveId);
    return q.range(desde, hasta);
  });
  if (solicitudesRaw === null) return { ok: false };

  const atencionesRaw = await leerPaginado((desde, hasta) =>
    supabase
      .from("atencion_traslado")
      .select("id, solicitud_id")
      .order("id", { ascending: true })
      .range(desde, hasta),
  );
  if (atencionesRaw === null) return { ok: false };

  const eventosRaw = await leerPaginado((desde, hasta) => {
    let q = supabase
      .from("evento")
      .select("id, agregado, agregado_id, tipo, datos, origen, ocurrido_en, recibido_en")
      .order("ocurrido_en", { ascending: true })
      .order("id", { ascending: true });
    if (filtros.desde) q = q.gte("ocurrido_en", inicioDiaChile(filtros.desde));
    if (filtros.hasta) q = q.lt("ocurrido_en", finDiaChile(filtros.hasta));
    return q.range(desde, hasta);
  });
  if (eventosRaw === null) return { ok: false };

  const exportacionesRaw = await leerPaginado((desde, hasta) =>
    supabase
      .from("exportacion_estadistica")
      .select("hasta, generado_en")
      .order("generado_en", { ascending: true })
      .range(desde, hasta),
  );
  if (exportacionesRaw === null) return { ok: false };

  const solicitudes: SolicitudKpi[] = solicitudesRaw
    .filter(
      (r) =>
        typeof r.id === "string" &&
        Number.isInteger(Number(r.clave_id)) &&
        typeof r.recibida_en === "string",
    )
    .map((r) => ({ id: String(r.id), claveId: Number(r.clave_id), recibidaEn: String(r.recibida_en) }));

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

  return {
    ok: true,
    datos: { claves, solicitudes, atenciones, eventos, exportaciones },
  };
}
