import type { SupabaseClient } from "@supabase/supabase-js";
import { finDiaChile, inicioDiaChile } from "@/lib/solicitud/bandeja";
import type { FilaOrigenExportacion } from "@/lib/exportacion/agregar";
import { crearClienteAdmin } from "./admin";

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

/** Igual a `max_rows` de `supabase/config.toml`: PostgREST corta en silencio si se pide más por respuesta. */
const TAMANO_PAGINA = 1000;
/** Tope de seguridad: 200 páginas son 200.000 solicitudes, muy por encima de 24 meses de piloto. */
const MAX_PAGINAS = 200;

const SELECCION_ORIGEN = `recibida_en, clave_id,
      recinto:destino_solicitado_id ( nombre ),
      atencion_traslado ( movil ( base ( codigo ), tipo_movil ( nombre ) ) )`;

async function leerFilasOrigen(
  supabase: SupabaseClient,
  desde: string,
  hasta: string,
): Promise<unknown[] | null> {
  const acumuladas: unknown[] = [];
  let total = Number.POSITIVE_INFINITY;
  for (let pagina = 0; acumuladas.length < total; pagina += 1) {
    if (pagina >= MAX_PAGINAS) return null;
    const { data, error, count } = await supabase
      .from("solicitud_traslado")
      .select(SELECCION_ORIGEN, pagina === 0 ? { count: "exact" } : undefined)
      .gte("recibida_en", inicioDiaChile(desde))
      .lt("recibida_en", finDiaChile(hasta))
      .order("recibida_en", { ascending: true })
      .order("id", { ascending: true })
      .range(acumuladas.length, acumuladas.length + TAMANO_PAGINA - 1);
    if (error || !Array.isArray(data)) return null;
    if (typeof count === "number") total = count;
    if (data.length === 0) break;
    acumuladas.push(...data);
  }
  return acumuladas;
}

export async function cargarOrigenExportacion(
  supabase: SupabaseClient,
  desde: string,
  hasta: string,
): Promise<ResultadoOrigenExportacion> {
  const data = await leerFilasOrigen(supabase, desde, hasta);
  if (data === null) return { ok: false };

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

const CODIGOS_VALIDACION = ["rango_invalido", "formato_invalido", "datos_invalidos"];

export async function registrarExportacion(
  actorId: string,
  entrada: {
    desde: string;
    hasta: string;
    formato: "csv" | "xlsx";
    filas: number;
    hashSha256: string;
  },
  crearCliente = crearClienteAdmin,
): Promise<{ ok: true; id: string } | { ok: false; codigo: string }> {
  const { data, error } = await crearCliente().rpc("registrar_exportacion_estadistica", {
    p_actor_id: actorId,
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
        : CODIGOS_VALIDACION.find((codigo) => error.message.includes(codigo)) ?? "error_interno";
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
