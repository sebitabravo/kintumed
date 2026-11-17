import type { SupabaseClient } from "@supabase/supabase-js";
import { finDiaChile, inicioDiaChile } from "@/lib/solicitud/bandeja";
import type { FilaOrigenExportacion } from "@/lib/exportacion/agregar";

const comoRegistro = (fila: unknown): Record<string, unknown> =>
  fila && typeof fila === "object" ? (fila as Record<string, unknown>) : {};

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

export type RegistroExportacion = {
  id: string;
  desde: string;
  hasta: string;
  formato: string;
  filas: number;
  hashSha256: string;
  generadoEn: string;
};

export type ResultadoOrigenExportacion = { ok: true; filas: FilaOrigenExportacion[] } | { ok: false };

export async function cargarOrigenExportacion(
  supabase: SupabaseClient,
  desde: string,
  hasta: string,
): Promise<ResultadoOrigenExportacion> {
  const { data, error } = await supabase
    .from("solicitud_traslado")
    .select(
      `recibida_en, clave_id,
      recinto:destino_solicitado_id ( nombre ),
      atencion_traslado ( movil ( base ( codigo ), tipo_movil ( nombre ) ) )`,
    )
    .gte("recibida_en", inicioDiaChile(desde))
    .lt("recibida_en", finDiaChile(hasta));

  if (error || !Array.isArray(data)) return { ok: false };

  const filas: FilaOrigenExportacion[] = data.map((fila) => {
    const registro = comoRegistro(fila);
    const recinto = comoRegistro(registro.recinto);
    const atencion = comoRegistro(
      Array.isArray(registro.atencion_traslado)
        ? registro.atencion_traslado[0]
        : registro.atencion_traslado,
    );
    const movil = comoRegistro(atencion.movil);
    const base = comoRegistro(movil.base);
    const tipo = comoRegistro(movil.tipo_movil);
    return {
      recibidaEn: String(registro.recibida_en ?? ""),
      claveId: Number(registro.clave_id),
      recintoNombre: texto(recinto.nombre) ?? "Destino no disponible",
      tipoMovilNombre: texto(tipo.nombre),
      baseCodigo: texto(base.codigo),
    };
  });

  return { ok: true, filas: filas.filter((f) => f.recibidaEn && Number.isInteger(f.claveId)) };
}

export async function registrarExportacion(
  supabase: SupabaseClient,
  entrada: {
    desde: string;
    hasta: string;
    formato: "csv" | "xlsx";
    filas: number;
    hashSha256: string;
  },
): Promise<{ ok: true; id: string } | { ok: false; codigo: string }> {
  const { data, error } = await supabase.rpc("registrar_exportacion_estadistica", {
    p_desde: entrada.desde,
    p_hasta: entrada.hasta,
    p_formato: entrada.formato,
    p_filas: entrada.filas,
    p_hash_sha256: entrada.hashSha256,
  });
  if (error) {
    const codigo =
      error.code === "42501" || error.message.includes("rol_no_autorizado")
        ? "rol_no_autorizado"
        : error.message.includes("rango_invalido")
          ? "rango_invalido"
          : "error_interno";
    return { ok: false, codigo };
  }
  if (typeof data !== "string") return { ok: false, codigo: "error_interno" };
  return { ok: true, id: data };
}

export async function listarExportaciones(
  supabase: SupabaseClient,
  limite = 20,
): Promise<RegistroExportacion[] | null> {
  const { data, error } = await supabase
    .from("exportacion_estadistica")
    .select("id, desde, hasta, formato, filas, hash_sha256, generado_en")
    .order("generado_en", { ascending: false })
    .limit(limite);
  if (error || !Array.isArray(data)) return null;
  return data.map((fila) => {
    const registro = comoRegistro(fila);
    return {
      id: String(registro.id),
      desde: String(registro.desde),
      hasta: String(registro.hasta),
      formato: String(registro.formato),
      filas: Number(registro.filas),
      hashSha256: String(registro.hash_sha256),
      generadoEn: String(registro.generado_en),
    };
  });
}