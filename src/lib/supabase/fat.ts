// Adaptador de lectura de la FAT; las consultas usan el cliente del usuario para conservar RLS.
import type { SupabaseClient } from "@supabase/supabase-js";

type Registro = Record<string, unknown>;
type BaseAtencion = {
  id: string;
  numero: number;
  solicitudFolio?: number | null;
  estado: string;
  pacienteCodigo: string;
  origen: string;
  destino: string;
  programadaPara: string | null;
  tipoMovil: string;
};

export type AtencionAsignada = BaseAtencion;
export type HitoFat = {
  id: string;
  codigo: string;
  orden: number;
  // `pendiente`: el hito está en la cola local y el servidor aún no lo acepta (RF-38).
  registrado: { id: string; ocurridoEn: string; pendiente?: boolean } | null;
};
export type DocumentoFat = { id: number; nombre: string; marcado: boolean };
export type PreparacionFat = {
  id: number;
  codigo: string;
  nombre: string;
  vigente: boolean;
  marcado: boolean;
};
export type Fat = BaseAtencion & {
  solicitudEstado: string;
  motivoSuspension: string | null;
  hitos: HitoFat[];
  documentos: DocumentoFat[];
  preparaciones: PreparacionFat[];
  requerimientos: string[];
};
export type Resultado<T> = { ok: true; [key: string]: T | true } | { ok: false; motivo: "no_encontrada" | "error" };
export type ResultadoListaAtenciones =
  | { ok: true; atenciones: AtencionAsignada[] }
  | { ok: false; motivo: "error" };
export type ResultadoFat = { ok: true; fat: Fat } | { ok: false; motivo: "no_encontrada" | "error" };

const comoRegistro = (valor: unknown): Registro =>
  valor !== null && typeof valor === "object" && !Array.isArray(valor) ? (valor as Registro) : {};
const comoFilas = (valor: unknown): Registro[] =>
  Array.isArray(valor) ? valor.map(comoRegistro) : [];
const comoIds = (filas: Registro[], campo: string): number[] => [
  ...new Set(filas.map((fila) => Number(fila[campo])).filter((id) => Number.isInteger(id) && id > 0)),
];
const texto = (valor: unknown, alternativo: string): string =>
  typeof valor === "string" && valor.trim() ? valor : alternativo;
const codigoPaciente = (valor: unknown): string =>
  typeof valor === "string" && /^PAC-[0-9]+$/.test(valor) ? valor : "Código no disponible";

const TAMANO_LOTE_IN = 150;

async function consultarPorLotes<T extends string | number>(
  ids: readonly T[],
  construir: (lote: T[]) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Registro[] | null> {
  if (ids.length === 0) return [];
  const acumulado: Registro[] = [];
  for (let i = 0; i < ids.length; i += TAMANO_LOTE_IN) {
    const { data, error } = await construir(ids.slice(i, i + TAMANO_LOTE_IN));
    if (error) return null;
    acumulado.push(...comoFilas(data));
  }
  return acumulado;
}

async function cargarDatosBase(supabase: SupabaseClient, atenciones: Registro[]) {
  const solicitudIds = atenciones.map((fila) => String(fila.solicitud_id ?? "")).filter(Boolean);
  if (solicitudIds.length !== atenciones.length) return null;

  const solicitudes = await consultarPorLotes([...new Set(solicitudIds)], (lote) =>
    supabase
      .from("solicitud_traslado")
      .select(
        "id, folio, paciente_id, servicio_origen_id, destino_solicitado_id, programada_para, estado, motivo_suspension_id",
      )
      .in("id", lote),
  );
  if (!solicitudes || solicitudes.length !== solicitudIds.length) return null;

  const servicioIds = comoIds(solicitudes, "servicio_origen_id");
  const recintoIds = comoIds(solicitudes, "destino_solicitado_id");
  const pacienteIds = [...new Set(solicitudes.map((fila) => String(fila.paciente_id ?? "")).filter(Boolean))];
  const movilIds = comoIds(atenciones, "movil_id");
  const [servicios, pacientesData, movilesData] = await Promise.all([
    servicioIds.length
      ? consultarPorLotes(servicioIds, (lote) =>
          supabase.from("servicio").select("id, recinto_id, nombre").in("id", lote),
        )
      : Promise.resolve(null),
    pacienteIds.length
      ? consultarPorLotes(pacienteIds, (lote) =>
          supabase.from("paciente").select("id, codigo_sintetico").in("id", lote),
        )
      : Promise.resolve(null),
    movilIds.length
      ? consultarPorLotes(movilIds, (lote) =>
          supabase.from("movil").select("id, tipo_movil_id").in("id", lote),
        )
      : Promise.resolve(null),
  ]);
  if (!servicios || !pacientesData || !movilesData) return null;

  const origenIds = comoIds(servicios, "recinto_id");
  const todosRecintoIds = [...new Set([...recintoIds, ...origenIds])];
  const tiposMovilIds = comoIds(movilesData, "tipo_movil_id");
  const [recintosData, tiposMovilData] = await Promise.all([
    todosRecintoIds.length
      ? consultarPorLotes(todosRecintoIds, (lote) =>
          supabase.from("recinto").select("id, nombre").in("id", lote),
        )
      : Promise.resolve([]),
    tiposMovilIds.length
      ? consultarPorLotes(tiposMovilIds, (lote) =>
          supabase.from("tipo_movil").select("id, nombre").in("id", lote),
        )
      : Promise.resolve(null),
  ]);
  if (!recintosData || !tiposMovilData) return null;

  const recintos = new Map<number, string>(
    recintosData.map((fila) => [
      Number(fila.id),
      texto(fila.nombre, "Recinto no disponible"),
    ]),
  );
  const serviciosPorId = new Map(servicios.map((fila) => [Number(fila.id), fila]));
  const pacientes = new Map(
    pacientesData.map((fila) => [String(fila.id), codigoPaciente(fila.codigo_sintetico)]),
  );
  const tipoPorMovilId = new Map(
    movilesData.map((fila) => [Number(fila.id), Number(fila.tipo_movil_id)]),
  );
  const tiposMovil = new Map<number, string>(
    tiposMovilData.map((fila) => [Number(fila.id), texto(fila.nombre, "Tipo de móvil no disponible")]),
  );
  const solicitudesPorId = new Map(solicitudes.map((fila) => [String(fila.id), fila]));

  const base: BaseAtencion[] = [];
  for (const atencion of atenciones) {
    const solicitud = solicitudesPorId.get(String(atencion.solicitud_id));
    if (!solicitud) return null;
    const servicioOrigen = serviciosPorId.get(Number(solicitud.servicio_origen_id));
    if (!servicioOrigen) return null;
    const tipoMovilId = tipoPorMovilId.get(Number(atencion.movil_id));
    const folioNumero = Number(solicitud.folio);
    base.push({
      id: String(atencion.id),
      numero: Number(atencion.numero_fat),
      solicitudFolio: Number.isInteger(folioNumero) && folioNumero > 0 ? folioNumero : null,
      estado: String(atencion.estado),
      pacienteCodigo: pacientes.get(String(solicitud.paciente_id)) ?? "Código no disponible",
      origen: `${recintos.get(Number(servicioOrigen.recinto_id)) ?? "Origen no disponible"} · ` +
        texto(servicioOrigen.nombre, "Servicio no disponible"),
      destino: recintos.get(Number(solicitud.destino_solicitado_id)) ?? "Destino no disponible",
      programadaPara:
        typeof solicitud.programada_para === "string" ? solicitud.programada_para : null,
      tipoMovil: tipoMovilId === undefined ? "Tipo de móvil no disponible" :
        (tiposMovil.get(tipoMovilId) ?? "Tipo de móvil no disponible"),
    });
  }
  return { base, solicitudesPorId, serviciosPorId, todosRecintoIds };
}

export async function cargarAtencionesAsignadas(
  supabase: SupabaseClient,
): Promise<ResultadoListaAtenciones> {
  const atencionesResp = await supabase
    .from("atencion_traslado")
    .select("id, numero_fat, solicitud_id, movil_id, estado")
    .order("numero_fat", { ascending: false });
  if (atencionesResp.error) return { ok: false, motivo: "error" };
  const atenciones = comoFilas(atencionesResp.data);
  if (atenciones.length === 0) return { ok: true, atenciones: [] };
  const datos = await cargarDatosBase(supabase, atenciones);
  if (!datos) return { ok: false, motivo: "error" };
  // Las atenciones abiertas aparecen primero (por número FAT descendente), seguidas por las cerradas.
  const ordenadas = [...datos.base].sort((a, b) => {
    const aCerrada = a.estado === "cerrada" ? 1 : 0;
    const bCerrada = b.estado === "cerrada" ? 1 : 0;
    return aCerrada - bCerrada || b.numero - a.numero;
  });
  return { ok: true, atenciones: ordenadas };
}

export async function cargarFat(supabase: SupabaseClient, id: string): Promise<ResultadoFat> {
  const atencionResp = await supabase
    .from("atencion_traslado")
    .select("id, numero_fat, solicitud_id, movil_id, estado")
    .eq("id", id)
    .maybeSingle();
  if (atencionResp.error) return { ok: false, motivo: "error" };
  if (!atencionResp.data) return { ok: false, motivo: "no_encontrada" };

  const atencion = comoRegistro(atencionResp.data);
  const solicitudId = String(atencion.solicitud_id ?? "");
  if (!solicitudId) return { ok: false, motivo: "error" };
  // Ejecuta los datos base y los catálogos/hitos de la atención en paralelo para ahorrar dos saltos SSR.
  const [
    datos,
    hitosResp,
    tiposHitoResp,
    documentosResp,
    documentosTipoResp,
    preparacionesResp,
    preparacionesTipoResp,
    requerimientosAtencionResp,
  ] = await Promise.all([
    cargarDatosBase(supabase, [atencion]),
    supabase.from("hito_atencion").select("id, tipo_hito_id, ocurrido_en").eq("atencion_id", id),
    supabase.from("tipo_hito").select("id, codigo, orden").order("orden"),
    supabase.from("documento_atencion").select("documento_tipo_id").eq("atencion_id", id),
    supabase.from("documento_tipo").select("id, nombre").order("id"),
    supabase.from("preparacion_atencion").select("preparacion_tipo_id").eq("atencion_id", id),
    supabase.from("preparacion_tipo").select("id, codigo, nombre, vigente").order("id"),
    supabase.from("solicitud_requerimiento").select("requerimiento_id").eq("solicitud_id", solicitudId),
  ]);
  if (!datos || hitosResp.error || tiposHitoResp.error || documentosResp.error || documentosTipoResp.error ||
      preparacionesResp.error || preparacionesTipoResp.error || requerimientosAtencionResp.error) {
    return { ok: false, motivo: "error" };
  }

  const base = datos.base[0];
  const solicitud = datos.solicitudesPorId.get(solicitudId);
  if (!base || !solicitud) return { ok: false, motivo: "error" };
  const solicitudEstado = texto(solicitud.estado, "");
  const requerimientoIds = comoIds(comoFilas(requerimientosAtencionResp.data), "requerimiento_id");
  const [requerimientosResp, motivoResp] = await Promise.all([
    requerimientoIds.length
      ? supabase.from("requerimiento").select("id, nombre").in("id", requerimientoIds)
      : Promise.resolve({ data: [], error: null }),
    solicitudEstado === "suspendida" && solicitud.motivo_suspension_id != null
      ? supabase.from("motivo_suspension").select("nombre").eq("id", solicitud.motivo_suspension_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (requerimientosResp.error || motivoResp.error) return { ok: false, motivo: "error" };
  const motivoSuspension = motivoResp.data ? texto(comoRegistro(motivoResp.data).nombre, "") || null : null;

  const hitosRegistrados = new Map(
    comoFilas(hitosResp.data).map((fila) => [Number(fila.tipo_hito_id), {
      id: String(fila.id), ocurridoEn: String(fila.ocurrido_en),
    }]),
  );
  const hitos = comoFilas(tiposHitoResp.data)
    .map((fila) => ({
      id: String(fila.codigo),
      codigo: String(fila.codigo),
      orden: Number(fila.orden),
      registrado: hitosRegistrados.get(Number(fila.id)) ?? null,
    }))
    .filter((fila) => fila.codigo && Number.isInteger(fila.orden))
    .sort((a, b) => a.orden - b.orden);
  const documentosMarcados = new Set(comoFilas(documentosResp.data).map((fila) => Number(fila.documento_tipo_id)));
  const documentos = comoFilas(documentosTipoResp.data).map((fila) => ({
    id: Number(fila.id),
    nombre: texto(fila.nombre, "Documento no disponible"),
    marcado: documentosMarcados.has(Number(fila.id)),
  }));
  const preparacionesMarcadas = new Set(
    comoFilas(preparacionesResp.data).map((fila) => Number(fila.preparacion_tipo_id)),
  );
  const preparaciones = comoFilas(preparacionesTipoResp.data).map((fila) => ({
    id: Number(fila.id),
    codigo: String(fila.codigo),
    nombre: texto(fila.nombre, "Preparación no disponible"),
    vigente: fila.vigente === true,
    marcado: preparacionesMarcadas.has(Number(fila.id)),
  }));
  const requerimientos = comoFilas(requerimientosResp.data)
    .map((fila) => texto(fila.nombre, ""))
    .filter(Boolean);
  return {
    ok: true, fat: { ...base, solicitudEstado, motivoSuspension, hitos, documentos, preparaciones, requerimientos },
  };
}
