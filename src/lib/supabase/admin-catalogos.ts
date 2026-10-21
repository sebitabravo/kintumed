// Adaptador Supabase del puerto de catálogos (KIN-028, CU-14). Requiere el cliente service_role.
// Las altas y bajas lógicas van por funciones SQL (migración 00032): actor, validación y auditoría en una transacción.
import type { SupabaseClient } from "@supabase/supabase-js";
import { type CatalogoAdministrable, definicionCatalogo } from "@/lib/admin/catalogos";
import type {
  OpcionReferencia,
  PaginaCatalogo,
  PuertoAdminCatalogos,
} from "@/lib/admin/servicio-catalogos";
import { crearPuertoAdminUsuarios } from "./admin-usuarios";

const TAMANO_PAGINA = 50;

const CODIGOS_CONOCIDOS = new Set([
  "rol_no_autorizado",
  "elemento_no_encontrado",
  "catalogo_no_admitido",
  "referencia_invalida",
  "catalogo_inactivo",
]);

// Los errores de PostgreSQL llegan con SQLSTATE en `code`; las excepciones propias, en `message`.
function codigoDeError(error: { code?: string; message: string }): string {
  const mensaje = error.message.trim();
  if (CODIGOS_CONOCIDOS.has(mensaje)) return mensaje === "catalogo_no_admitido" ? "datos_invalidos" : mensaje;
  if (error.code === "23505") return "elemento_duplicado";
  if (error.code === "23503") return "referencia_invalida";
  if (error.code !== undefined && /^(22|23514)/.test(error.code)) return "datos_invalidos";
  return "error_interno";
}

export function crearPuertoAdminCatalogos(admin: SupabaseClient): PuertoAdminCatalogos {
  const usuarios = crearPuertoAdminUsuarios(admin);

  return {
    leerUsuario: usuarios.leerUsuario,
    registrarRechazo: usuarios.registrarRechazo,

    async listarElementos(catalogo: CatalogoAdministrable, pagina: number): Promise<PaginaCatalogo> {
      const desde = (pagina - 1) * TAMANO_PAGINA;
      const { data, count, error } = await admin
        .from(catalogo)
        .select(definicionCatalogo(catalogo).columnas.join(", "), { count: "exact" })
        .order("id")
        .range(desde, desde + TAMANO_PAGINA - 1);
      if (error) throw new Error(`listar ${catalogo}: ${error.message}`);
      return {
        filas: (data ?? []) as unknown as PaginaCatalogo["filas"],
        total: count ?? 0,
        tamanoPagina: TAMANO_PAGINA,
      };
    },

    async listarOpciones(tabla: "tipo_movil" | "base"): Promise<OpcionReferencia[]> {
      const consulta = admin.from(tabla).select("id, codigo, nombre").order("id");
      // Solo bases vigentes: las inactivas esperan confirmación de la unidad (D-31).
      const { data, error } = tabla === "base" ? await consulta.eq("vigente", true) : await consulta;
      if (error) throw new Error(`opciones ${tabla}: ${error.message}`);
      return (data ?? []).map((fila) => ({ id: fila.id, etiqueta: `${fila.codigo} · ${fila.nombre}` }));
    },

    async agregarElemento(actorId, catalogo, datos) {
      const { data, error } = await admin.rpc("admin_agregar_elemento_catalogo", {
        p_actor: actorId,
        p_tabla: catalogo,
        p_datos: datos,
      });
      if (error) return { ok: false, codigo: codigoDeError(error) };
      return { ok: true, id: Number(data) };
    },

    async cambiarVigencia(actorId, catalogo, id, vigente) {
      const { error } = await admin.rpc("admin_cambiar_vigencia_catalogo", {
        p_actor: actorId,
        p_tabla: catalogo,
        p_id: id,
        p_vigente: vigente,
      });
      return error ? { ok: false, codigo: codigoDeError(error) } : { ok: true };
    },
  };
}
