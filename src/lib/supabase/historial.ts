// Adaptador de lectura del historial (KIN-012). RLS limita la consulta a roles autorizados;
// esta capa devuelve datos normalizados y nunca expone el payload crudo de `evento`.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EstadoSolicitud } from "@/lib/estados";
import {
  reconstruirEstado,
  reconstruirHistorial,
  type CatalogosHistorial,
  type EventoHistorial,
} from "@/lib/solicitud/historial";

export type HistorialCargado = {
  solicitud: {
    id: string;
    folio: number;
    estado: EstadoSolicitud;
    recibidaEn: string;
    clave: string;
    destino: string;
  };
  entradas: ReturnType<typeof reconstruirHistorial>;
  estadoReconstruido: EstadoSolicitud | null;
};

export type ResultadoHistorial =
  | { ok: true; historial: HistorialCargado }
  | { ok: false; motivo: "no_encontrada" | "error" };

type Registro = Record<string, unknown>;

const comoRegistro = (valor: unknown): Registro =>
  valor !== null && typeof valor === "object" ? (valor as Registro) : {};

function comoFilas(valor: unknown): Registro[] {
  return Array.isArray(valor) ? valor.map(comoRegistro) : [];
}

function comoMapaNumerico(filas: Registro[]): Map<number, string> {
  return new Map(
    filas
      .filter((fila) => Number.isInteger(Number(fila.id)) && typeof fila.nombre === "string")
      .map((fila) => [Number(fila.id), fila.nombre as string]),
  );
}

function comoEvento(fila: Registro): EventoHistorial | null {
  if (
    typeof fila.id !== "string" ||
    typeof fila.agregado !== "string" ||
    typeof fila.agregado_id !== "string" ||
    typeof fila.tipo !== "string" ||
    (typeof fila.actor_id !== "string" && fila.actor_id !== null) ||
    typeof fila.origen !== "string" ||
    typeof fila.ocurrido_en !== "string" ||
    typeof fila.recibido_en !== "string" ||
    (fila.estado_anterior !== null && typeof fila.estado_anterior !== "string") ||
    (fila.estado_nuevo !== null && typeof fila.estado_nuevo !== "string") ||
    (fila.datos !== null &&
      (typeof fila.datos !== "object" || Array.isArray(fila.datos)))
  ) {
    return null;
  }

  return {
    id: fila.id,
    agregado: fila.agregado,
    tipo: fila.tipo,
    estadoAnterior: typeof fila.estado_anterior === "string" ? fila.estado_anterior : null,
    estadoNuevo: typeof fila.estado_nuevo === "string" ? fila.estado_nuevo : null,
    datos: fila.datos as Record<string, unknown> | null,
    actorId: fila.actor_id,
    origen: fila.origen,
    ocurridoEn: fila.ocurrido_en,
    recibidoEn: fila.recibido_en,
  };
}

export async function cargarHistorialSolicitud(
  supabase: SupabaseClient,
  solicitudId: string,
): Promise<ResultadoHistorial> {
  const solicitudResp = await supabase
    .from("solicitud_traslado")
    .select("id, folio, estado, recibida_en, clave_id, destino_solicitado_id")
    .eq("id", solicitudId)
    .maybeSingle();
  if (solicitudResp.error) return { ok: false, motivo: "error" };
  if (!solicitudResp.data) return { ok: false, motivo: "no_encontrada" };

  const filaSolicitud = comoRegistro(solicitudResp.data);
  const atencionesResp = await supabase
    .from("atencion_traslado")
    .select("id")
    .eq("solicitud_id", solicitudId);
  if (atencionesResp.error) return { ok: false, motivo: "error" };

  const atencionIds = comoFilas(atencionesResp.data)
    .map((fila) => fila.id)
    .filter((id): id is string => typeof id === "string");
  const agregadoIds = [solicitudId, ...atencionIds];
  const eventosResp = await supabase
    .from("evento")
    .select(
      "id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo, datos, actor_id, origen, " +
        "ocurrido_en, recibido_en",
    )
    .in("agregado_id", agregadoIds)
    .in("agregado", ["solicitud_traslado", "solicitud", "atencion"])
    .order("ocurrido_en", { ascending: true })
    .order("recibido_en", { ascending: true })
    .order("id", { ascending: true });
  if (eventosResp.error) return { ok: false, motivo: "error" };

  if (!Array.isArray(eventosResp.data)) return { ok: false, motivo: "error" };
  const eventosParseados = eventosResp.data.map((fila) =>
    fila !== null && typeof fila === "object" && !Array.isArray(fila)
      ? comoEvento(fila as Registro)
      : null,
  );
  if (eventosParseados.some((evento) => evento === null)) {
    return { ok: false, motivo: "error" };
  }
  const eventos = eventosParseados as EventoHistorial[];
  const recintoIds = [...new Set(
    eventos
      .filter((evento) => evento.tipo === "intento_cama")
      .map((evento) => evento.datos?.recinto_id)
      .filter((id): id is number => typeof id === "number" && Number.isInteger(id)),
  )];
  const [claveResp, destinoResp, motivosResp, motivosSuspensionResp, recintosResp] = await Promise.all([
    supabase.from("clave_traslado").select("id, descripcion").eq("id", filaSolicitud.clave_id).maybeSingle(),
    supabase.from("recinto").select("id, nombre").eq("id", filaSolicitud.destino_solicitado_id).maybeSingle(),
    supabase.from("motivo_rechazo").select("id, nombre"),
    supabase.from("motivo_suspension").select("id, nombre"),
    recintoIds.length > 0
      ? supabase.from("recinto").select("id, nombre").in("id", recintoIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (
    claveResp.error ||
    destinoResp.error ||
    motivosResp.error ||
    motivosSuspensionResp.error ||
    recintosResp.error
  ) {
    return { ok: false, motivo: "error" };
  }

  const catalogos: CatalogosHistorial = {
    recintos: comoMapaNumerico(comoFilas(recintosResp.data)),
    motivosRechazo: comoMapaNumerico(comoFilas(motivosResp.data)),
    motivosSuspension: comoMapaNumerico(comoFilas(motivosSuspensionResp.data)),
  };
  const clave = comoRegistro(claveResp.data);
  const destino = comoRegistro(destinoResp.data);

  return {
    ok: true,
    historial: {
      solicitud: {
        id: String(filaSolicitud.id),
        folio: Number(filaSolicitud.folio),
        estado: filaSolicitud.estado as EstadoSolicitud,
        recibidaEn: String(filaSolicitud.recibida_en),
        clave: typeof clave.descripcion === "string" ? clave.descripcion : "Clave no disponible",
        destino: typeof destino.nombre === "string" ? destino.nombre : "Destino no disponible",
      },
      entradas: reconstruirHistorial(eventos, catalogos),
      estadoReconstruido: reconstruirEstado(eventos),
    },
  };
}
