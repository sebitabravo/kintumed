// Adaptador de lectura de la bandeja (KIN-011). Es la única capa que conoce las tablas de Supabase
// para esta pantalla (D-07); la página y la API reciben datos ya normalizados.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ESTADOS_CON_SUSPENSION_POR_INCIDENTE,
  estadosDePropietario,
  finDiaChile,
  inicioDiaChile,
  interpretarBusqueda,
  rangoBandeja,
  type FilaBandeja,
  type FiltrosBandeja,
  type SuspensionPendiente,
} from "@/lib/solicitud/bandeja";

export type ClaveOpcion = {
  id: number;
  descripcion: string;
  requiereCama: boolean;
  vigente: boolean;
};

type PaginaBandeja = { ok: true; filas: FilaBandeja[]; total: number } | { ok: false };

export type OpcionesBandeja = { conSuspensiones: boolean };

export type ResultadoBandeja =
  | { ok: true; filas: FilaBandeja[]; total: number; suspensiones: SuspensionPendiente[] }
  | { ok: false };

const comoRegistro = (fila: unknown): Record<string, unknown> =>
  fila && typeof fila === "object" ? (fila as Record<string, unknown>) : {};

export type ResultadoSuspensiones = { ok: true; pendientes: SuspensionPendiente[] } | { ok: false };

// Aviso de la operadora (CU-19, flujo alterno): traslados en ruta cuyo incidente pidió la suspensión.
// Primero se acotan los traslados en ruta y después se leen solo sus eventos. Solo lectura: la RLS ya deja
// a la operadora ver estas filas.
export async function cargarSuspensionesPendientes(supabase: SupabaseClient): Promise<ResultadoSuspensiones> {
  const { data: enRuta, error: errorEnRuta } = await supabase
    .from("solicitud_traslado")
    .select("id, folio")
    .in("estado", [...ESTADOS_CON_SUSPENSION_POR_INCIDENTE])
    .order("folio", { ascending: true });
  if (errorEnRuta) return { ok: false };

  const solicitudes = (Array.isArray(enRuta) ? enRuta : []).map((fila) => {
    const registro = comoRegistro(fila);
    return { id: String(registro.id), folio: Number(registro.folio) };
  });
  if (solicitudes.length === 0) return { ok: true, pendientes: [] };

  const { data: eventos, error: errorEventos } = await supabase
    .from("evento")
    .select("agregado_id")
    .eq("agregado", "solicitud_traslado")
    .eq("tipo", "suspension_solicitada")
    .in("agregado_id", solicitudes.map((solicitud) => solicitud.id));
  if (errorEventos) return { ok: false };

  const conSuspension = new Set(
    (Array.isArray(eventos) ? eventos : []).map((fila) => String(comoRegistro(fila).agregado_id)),
  );
  return { ok: true, pendientes: solicitudes.filter((solicitud) => conSuspension.has(solicitud.id)) };
}

// El aviso es opcional: si su consulta falla, la bandeja se muestra igual, sin aviso.
async function suspensionesParaAviso(supabase: SupabaseClient): Promise<SuspensionPendiente[]> {
  const resultado = await cargarSuspensionesPendientes(supabase);
  return resultado.ok ? resultado.pendientes : [];
}

export async function cargarClaves(supabase: SupabaseClient): Promise<ClaveOpcion[] | null> {
  // Se cargan también las claves inactivas para resolver metadatos de filas históricas; la página
  // decide cuáles ofrece en el filtro. La 11 se carga inactiva por D-31.
  const { data, error } = await supabase
    .from("clave_traslado")
    .select("id, descripcion, requiere_cama, vigente")
    .order("id");
  if (error) return null;

  return (Array.isArray(data) ? data : [])
    .map((fila) => {
      const registro = comoRegistro(fila);
      return {
        id: Number(registro.id),
        descripcion:
          typeof registro.descripcion === "string" && registro.descripcion.trim()
            ? registro.descripcion
            : "Clave no disponible",
        requiereCama: registro.requiere_cama === true,
        vigente: registro.vigente === true,
      };
    })
    .filter((clave) => Number.isInteger(clave.id) && clave.id > 0);
}

// Solo la operadora pide el aviso. Corre en paralelo con la página porque no depende del filtro.
export async function cargarBandeja(
  supabase: SupabaseClient,
  filtros: FiltrosBandeja,
  claves: readonly ClaveOpcion[],
  opciones: OpcionesBandeja = { conSuspensiones: false },
): Promise<ResultadoBandeja> {
  const [suspensiones, pagina] = await Promise.all([
    opciones.conSuspensiones ? suspensionesParaAviso(supabase) : Promise.resolve([]),
    leerPaginaBandeja(supabase, filtros, claves),
  ]);
  if (!pagina.ok) return pagina;
  const enSuspension = new Set(suspensiones.map((s) => s.id));
  const filas =
    enSuspension.size === 0
      ? pagina.filas
      : pagina.filas.map((fila) => ({ ...fila, suspensionPendiente: enSuspension.has(fila.id) }));
  return { ok: true, filas, total: pagina.total, suspensiones };
}

async function leerPaginaBandeja(
  supabase: SupabaseClient,
  filtros: FiltrosBandeja,
  claves: readonly ClaveOpcion[],
): Promise<PaginaBandeja> {
  const busqueda = interpretarBusqueda(filtros.q);
  if (busqueda === null) return { ok: false };

  const [tipoMovilResp, pacienteResp] = await Promise.all([
    filtros.tipoMovil
      ? supabase.from("tipo_movil").select("id").eq("codigo", filtros.tipoMovil).maybeSingle()
      : Promise.resolve(null),
    busqueda.tipo === "paciente"
      ? supabase.from("paciente").select("id").eq("codigo_sintetico", busqueda.codigo).maybeSingle()
      : Promise.resolve(null),
  ]);

  let tipoMovilId: number | null = null;
  if (tipoMovilResp) {
    if (tipoMovilResp.error) return { ok: false };
    if (!tipoMovilResp.data) return { ok: true, filas: [], total: 0 };
    tipoMovilId = Number(comoRegistro(tipoMovilResp.data).id);
    if (!Number.isInteger(tipoMovilId) || tipoMovilId <= 0) return { ok: false };
  }

  let pacienteId: string | null = null;
  if (pacienteResp) {
    if (pacienteResp.error) return { ok: false };
    if (!pacienteResp.data) return { ok: true, filas: [], total: 0 };
    pacienteId = String(comoRegistro(pacienteResp.data).id);
  }

  let consulta = supabase
    .from("solicitud_traslado")
    .select(
      "id, folio, paciente_id, clave_id, destino_solicitado_id, tipo_movil_req_id, recibida_en, estado",
      {
        count: "exact",
      },
    );

  const estados = estadosDePropietario(filtros.propietario);
  if (estados) consulta = consulta.in("estado", estados);
  if (filtros.estado) consulta = consulta.eq("estado", filtros.estado);
  if (filtros.claveId !== undefined) consulta = consulta.eq("clave_id", filtros.claveId);
  if (tipoMovilId !== null) consulta = consulta.eq("tipo_movil_req_id", tipoMovilId);
  if (filtros.desde) consulta = consulta.gte("recibida_en", inicioDiaChile(filtros.desde));
  if (filtros.hasta) consulta = consulta.lt("recibida_en", finDiaChile(filtros.hasta));
  if (busqueda.tipo === "folio") consulta = consulta.eq("folio", busqueda.folio);
  if (pacienteId) consulta = consulta.eq("paciente_id", pacienteId);

  const { desde, hasta } = rangoBandeja(filtros.pagina);
  const { data, error, count } = await consulta
    .order("recibida_en", { ascending: true })
    // `recibida_en` no es único: sin desempate, el rango puede repetir u omitir filas entre páginas.
    .order("id", { ascending: true })
    .range(desde, hasta);
  if (error) return { ok: false };

  const filas = (Array.isArray(data) ? data : []).map(comoRegistro);
  if (filas.length === 0) return { ok: true, filas: [], total: count ?? 0 };

  const idsRecintos = [
    ...new Set(
      filas
        .map((fila) => Number(fila.destino_solicitado_id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  const idsPacientes = [
    ...new Set(
      filas
        .map((fila) => fila.paciente_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  ];

  const [recintosResp, pacientesResp] = await Promise.all([
    supabase.from("recinto").select("id, nombre").in("id", idsRecintos),
    supabase.from("paciente").select("id, codigo_sintetico").in("id", idsPacientes),
  ]);
  if (recintosResp.error || pacientesResp.error) return { ok: false };

  const recintos = new Map<number, string>(
    (Array.isArray(recintosResp.data) ? recintosResp.data : []).map((fila) => {
      const registro = comoRegistro(fila);
      return [Number(registro.id), String(registro.nombre ?? "")];
    }),
  );
  const pacientes = new Map<string, string>(
    (Array.isArray(pacientesResp.data) ? pacientesResp.data : []).map((fila) => {
      const registro = comoRegistro(fila);
      return [String(registro.id), String(registro.codigo_sintetico ?? "")];
    }),
  );
  const clavesPorId = new Map(claves.map((clave) => [clave.id, clave]));

  return {
    ok: true,
    total: count ?? filas.length,
    filas: filas.map((fila) => {
      const claveId = Number(fila.clave_id);
      const clave = clavesPorId.get(claveId);
      return {
        id: String(fila.id),
        folio: Number(fila.folio),
        pacienteCodigo: pacientes.get(String(fila.paciente_id)) ?? "Sin código",
        clave: clave?.descripcion ?? "Clave no disponible",
        destino: recintos.get(Number(fila.destino_solicitado_id)) ?? "Sin destino",
        recibidaEn: String(fila.recibida_en),
        estado: fila.estado as FilaBandeja["estado"],
        claveRequiereCama: clave?.requiereCama === true,
        suspensionPendiente: false,
      };
    }),
  };
}
