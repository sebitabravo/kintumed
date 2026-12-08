import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { UserRole } from "@/db/enums";
import { RESULTADOS_AUDITORIA, type ResultadoFiltroAuditoria } from "@/lib/auditoria/resultados";
import { esquemaFecha, MENSAJE_RANGO_FECHAS, refinarRangoFechas } from "@/lib/kpi/filtros";
import type { ResultadoAcceso } from "@/lib/login";
import { finDiaChile, inicioDiaChile } from "@/lib/solicitud/bandeja";

export type AccionAuditada =
  | "login"
  | "login_bloqueado"
  | "acceso_denegado"
  | "consulta_historial"
  | "cierre_mes"
  | "usuario_clave_restablecida"
  | "usuario_clave_cambiada"
  | "recuperacion_solicitada"
  | "recuperacion_confirmada"
  | "mfa_verificar"
  | "mfa_alta"
  | "mfa_baja";

export interface EntradaAuditoria {
  usuarioId: string | null;
  accion: AccionAuditada;
  recurso: string;
  resultado: ResultadoAcceso;
  ip: string | null;
  userAgent: string | null;
  ocurridoEn: Date;
}

// Escribe en auditoria_acceso (Tabla 62). Requiere el cliente service_role: RLS niega escritura al cliente.
export async function registrarAcceso(admin: SupabaseClient, entrada: EntradaAuditoria): Promise<void> {
  const { error } = await admin.from("auditoria_acceso").insert({
    usuario_id: entrada.usuarioId,
    accion: entrada.accion,
    recurso: entrada.recurso,
    resultado: entrada.resultado,
    ip: entrada.ip,
    user_agent: entrada.userAgent,
    ocurrido_en: entrada.ocurridoEn.toISOString(),
  });
  if (error) {
    const cierrePrevio = entrada.accion === "cierre_mes" && error.code === "23505" &&
      error.message.includes('"auditoria_acceso_cierre_mes_uidx"');
    if (!cierrePrevio) throw new Error(`No se pudo registrar el acceso en auditoria_acceso: ${error.message}`);
  }
}

// Astro lanza si el adaptador no expone la IP; la auditoría la admite nula.
export function direccionCliente(contexto: { readonly clientAddress: string }): string | null {
  try {
    return contexto.clientAddress || null;
  } catch {
    return null;
  }
}

// KIN-029 (RF-17, CU-15): la consulta de la auditoría solo la ve Jefatura y Administrador. La RLS
// de auditoria_acceso es el piso de defensa y también admite al rol auditor; el recorte a los dos
// roles del issue vive en middleware, API y navegación.
export const ROLES_AUDITORIA = ["jefatura", "admin"] as const satisfies readonly UserRole[];

export function puedeVerAuditoria(rol: UserRole): boolean {
  return (ROLES_AUDITORIA as readonly string[]).includes(rol);
}

export const TAMANO_PAGINA_AUDITORIA = 20;
export const TAMANOS_PAGINA_AUDITORIA = [10, 20, 50] as const;

// Tope de un rango con desde y hasta: un año calendario completo, con 29 de febrero. Un único límite no lo tiene.
export const MAXIMO_DIAS_RANGO_AUDITORIA = 366;

export const MENSAJES_ERROR_AUDITORIA = {
  pagina: "La página debe ser un número entero positivo.",
  tamano: "El tamaño de página debe ser 10, 20 o 50.",
  usuario: "Seleccione un usuario válido.",
  resultado: "Seleccione un resultado válido.",
  hasta: MENSAJE_RANGO_FECHAS,
  rango: `El rango no puede superar ${MAXIMO_DIAS_RANGO_AUDITORIA} días.`,
} as const;

export type CampoAuditoria = "pagina" | "tamano" | "usuario" | "desde" | "hasta" | "resultado";

const RESULTADOS_FILTRO = Object.keys(RESULTADOS_AUDITORIA) as ResultadoFiltroAuditoria[];

export const VALORES_RESULTADO_AUDITORIA: Record<ResultadoFiltroAuditoria, readonly string[]> = {
  exito: RESULTADOS_AUDITORIA.exito.valores,
  rechazo: RESULTADOS_AUDITORIA.rechazo.valores,
};

export type FiltrosAuditoria = {
  pagina: number;
  tamano: number;
  usuario?: string;
  desde?: string;
  hasta?: string;
  resultado?: ResultadoFiltroAuditoria;
};
export type ErrorAuditoria = { campo: CampoAuditoria; mensaje: string };

export type ResultadoConsultaAuditoria =
  | { ok: true; filtros: FiltrosAuditoria }
  | { ok: false; errores: ErrorAuditoria[] };

const DIA_MS = 86_400_000;

const milisegundosUtc = (fecha: string): number => {
  const [anio, mes, dia] = fecha.split("-").map(Number) as [number, number, number];
  return Date.UTC(anio, mes - 1, dia);
};

const ESQUEMA_CONSULTA_AUDITORIA = z
  .object({
    pagina: z.coerce
      .number({ error: MENSAJES_ERROR_AUDITORIA.pagina })
      .int({ error: MENSAJES_ERROR_AUDITORIA.pagina })
      .min(1, { error: MENSAJES_ERROR_AUDITORIA.pagina })
      .max(10_000, { error: MENSAJES_ERROR_AUDITORIA.pagina })
      .optional()
      .default(1),
    tamano: z.coerce
      .number({ error: MENSAJES_ERROR_AUDITORIA.tamano })
      .int({ error: MENSAJES_ERROR_AUDITORIA.tamano })
      .refine((valor) => (TAMANOS_PAGINA_AUDITORIA as readonly number[]).includes(valor), {
        error: MENSAJES_ERROR_AUDITORIA.tamano,
      })
      .optional()
      .default(TAMANO_PAGINA_AUDITORIA),
    usuario: z.uuid({ error: MENSAJES_ERROR_AUDITORIA.usuario }).optional(),
    desde: esquemaFecha.optional(),
    hasta: esquemaFecha.optional(),
    resultado: z.enum(RESULTADOS_FILTRO, { error: MENSAJES_ERROR_AUDITORIA.resultado }).optional(),
  })
  .superRefine((datos, ctx) => {
    if (!refinarRangoFechas(datos, ctx)) return;
    if (!datos.desde || !datos.hasta) return;
    const dias = (milisegundosUtc(datos.hasta) - milisegundosUtc(datos.desde)) / DIA_MS + 1;
    if (dias > MAXIMO_DIAS_RANGO_AUDITORIA) {
      ctx.addIssue({ code: "custom", path: ["hasta"], message: MENSAJES_ERROR_AUDITORIA.rango });
    }
  });

export function validarConsultaAuditoria(parametros: Record<string, string | undefined>): ResultadoConsultaAuditoria {
  const presentes = Object.fromEntries(
    Object.entries(parametros).filter(([, valor]) => typeof valor === "string" && valor.trim() !== ""),
  );
  const resultado = ESQUEMA_CONSULTA_AUDITORIA.safeParse(presentes);
  if (!resultado.success) {
    const errores = resultado.error.issues.map((issue) => ({
      campo: (issue.path[0] ?? "pagina") as CampoAuditoria,
      mensaje: issue.message,
    }));
    return { ok: false, errores };
  }
  return { ok: true, filtros: resultado.data };
}

const CLAVES_FILTRO_AUDITORIA = ["usuario", "desde", "hasta", "resultado"] as const;

// Solo los filtros activos: la paginación los repite en cada enlace sin arrastrar pagina ni tamano.
export function parametrosFiltrosAuditoria(filtros: FiltrosAuditoria): Record<string, string> {
  return Object.fromEntries(
    CLAVES_FILTRO_AUDITORIA.flatMap((clave) => {
      const valor = filtros[clave];
      return valor === undefined ? [] : [[clave, valor]];
    }),
  );
}

export type ActorAuditoria = { nombreVisible: string };
export type FilaAuditoria = {
  id: number;
  accion: string;
  recurso: string | null;
  resultado: string;
  ocurridoEn: string;
  actor: ActorAuditoria | null;
};

export type ResultadoAuditoria = { ok: true; filas: FilaAuditoria[]; total: number } | { ok: false };

const comoRegistro = (fila: unknown): Record<string, unknown> =>
  fila && typeof fila === "object" ? (fila as Record<string, unknown>) : {};

// Una cuenta sirve solo si id y nombre_visible llegan como texto.
const cuentaDeRegistro = (fila: unknown): ActorFiltroAuditoria | null => {
  const registro = comoRegistro(fila);
  return typeof registro.id === "string" && typeof registro.nombre_visible === "string"
    ? { id: registro.id, nombre: registro.nombre_visible }
    : null;
};

// Lectura paginada en orden descendente con desempate por id único: sin él, el rango puede repetir
// u omitir filas entre páginas (mismo cuidado que la bandeja). Metadatos de acceso solamente: la
// vista de auditoría nunca expone el payload de los eventos.
export async function cargarAuditoria(
  supabase: SupabaseClient,
  filtros: FiltrosAuditoria,
): Promise<ResultadoAuditoria> {
  const desde = (filtros.pagina - 1) * filtros.tamano;
  let consulta = supabase
    .from("auditoria_acceso")
    .select("id, usuario_id, accion, recurso, resultado, ocurrido_en", { count: "exact" });
  if (filtros.usuario) consulta = consulta.eq("usuario_id", filtros.usuario);
  // Rango [inicio, fin): incluye el último minuto del día en Santiago sin tomar el primero del siguiente.
  if (filtros.desde) consulta = consulta.gte("ocurrido_en", inicioDiaChile(filtros.desde));
  if (filtros.hasta) consulta = consulta.lt("ocurrido_en", finDiaChile(filtros.hasta));
  if (filtros.resultado) consulta = consulta.in("resultado", VALORES_RESULTADO_AUDITORIA[filtros.resultado]);
  const { data, error, count } = await consulta
    .order("ocurrido_en", { ascending: false })
    .order("id", { ascending: false })
    .range(desde, desde + filtros.tamano - 1);
  if (error) return { ok: false };

  const registros = (Array.isArray(data) ? data : []).map(comoRegistro);
  const idsActor = [
    ...new Set(
      registros
        .map((registro) => registro.usuario_id)
        .filter((valor): valor is string => typeof valor === "string"),
    ),
  ];

  const actores = new Map<string, string>();
  if (idsActor.length > 0) {
    const { data: cuentas, error: errorActores } = await supabase
      .from("usuario")
      .select("id, nombre_visible")
      .in("id", idsActor);
    if (errorActores) return { ok: false };
    for (const cuenta of Array.isArray(cuentas) ? cuentas : []) {
      const actor = cuentaDeRegistro(cuenta);
      if (actor) actores.set(actor.id, actor.nombre);
    }
  }

  return {
    ok: true,
    total: count ?? 0,
    filas: registros.map((registro) => ({
      id: Number(registro.id),
      accion: typeof registro.accion === "string" ? registro.accion : "",
      recurso: typeof registro.recurso === "string" ? registro.recurso : null,
      resultado: typeof registro.resultado === "string" ? registro.resultado : "",
      ocurridoEn: typeof registro.ocurrido_en === "string" ? registro.ocurrido_en : "",
      actor: typeof registro.usuario_id === "string" && actores.has(registro.usuario_id)
        ? { nombreVisible: actores.get(registro.usuario_id) ?? "Cuenta no disponible" }
        : null,
    })),
  };
}

export type ActorFiltroAuditoria = { id: string; nombre: string };

// Incluye las cuentas desactivadas: conservan registros históricos que el filtro debe poder encontrar.
export async function cargarActoresAuditoria(supabase: SupabaseClient): Promise<ActorFiltroAuditoria[] | null> {
  const { data, error } = await supabase
    .from("usuario")
    .select("id, nombre_visible")
    .order("nombre_visible", { ascending: true });
  if (error) return null;
  return (Array.isArray(data) ? data : []).flatMap((fila) => {
    const cuenta = cuentaDeRegistro(fila);
    return cuenta ? [cuenta] : [];
  });
}
