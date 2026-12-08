// Adaptador Supabase del puerto de administración de cuentas (KIN-028). Requiere el cliente service_role.
// Las escrituras van por funciones SQL transaccionales (migración 00031): cambio, auditoría y validación juntos.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserRole } from "@/db/enums";
import type { CambioCuenta } from "@/lib/admin/usuarios";
import type { FilaUsuario, PuertoAdminUsuarios, UsuarioListado } from "@/lib/admin/servicio-usuarios";
import { fijarMarcaCambioClave } from "@/lib/clave/exigencia";
import { registrarAcceso } from "./auditoria";
import { fijarClaveConMarca, type ContextoAuditoriaPeticion } from "./cambio-clave";

const TAMANO_PAGINA = 50;
// listUsers devuelve hasta 1000 cuentas por llamada; el piloto no supera ese volumen.
const MAXIMO_CUENTAS_AUTH = 1000;

const CODIGOS_CONOCIDOS = new Set([
  "rol_no_autorizado",
  "usuario_no_encontrado",
  "autodesactivacion",
  "ultimo_admin_activo",
  "rol_invalido",
]);

type Resultado = { ok: true } | { ok: false; codigo: string };

function codigoDeError(error: { message: string }): string {
  const codigo = error.message.trim();
  return CODIGOS_CONOCIDOS.has(codigo) ? codigo : "error_interno";
}

function esCorreoDuplicado(error: { code?: string; message: string }): boolean {
  return error.code === "email_exists" || /already (been )?registered/i.test(error.message);
}

export function crearPuertoAdminUsuarios(
  admin: SupabaseClient,
  contexto?: ContextoAuditoriaPeticion,
): PuertoAdminUsuarios {
  const ejecutar = async (funcion: string, parametros: Record<string, unknown>): Promise<Resultado> => {
    const { error } = await admin.rpc(funcion, parametros);
    return error ? { ok: false, codigo: codigoDeError(error) } : { ok: true };
  };

  return {
    async leerUsuario(id): Promise<FilaUsuario | null> {
      const { data, error } = await admin
        .from("usuario")
        .select("id, activo, rol:rol(codigo)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(`leer usuario: ${error.message}`);
      const rol = (data?.rol as unknown as { codigo: UserRole } | null)?.codigo;
      if (!data || !rol) return null;
      return { id: data.id, activo: data.activo, rol };
    },

    async crearCuentaAuth(correo, contrasena) {
      // La marca obliga a cambiar la clave en el primer ingreso (CU-13, cuentas con clave temporal).
      const { data, error } = await admin.auth.admin.createUser({
        email: correo,
        password: contrasena,
        email_confirm: true,
        app_metadata: fijarMarcaCambioClave(undefined, true),
      });
      if (error) return { error: esCorreoDuplicado(error) ? "correo_duplicado" : "fallo_auth" };
      return { id: data.user.id };
    },

    async eliminarCuentaAuth(id) {
      const { error } = await admin.auth.admin.deleteUser(id);
      return !error;
    },

    async fijarClaveTemporal(objetivoId, contrasena) {
      const fijada = await fijarClaveConMarca(admin, objetivoId, contrasena, true);
      return fijada.ok ? fijada : { ok: false, codigo: "error_interno" };
    },

    async registrarOperacion(actorId, accion, recurso) {
      await registrarAcceso(admin, {
        usuarioId: actorId,
        accion,
        recurso,
        resultado: "exito",
        ip: contexto?.ip ?? null,
        userAgent: contexto?.userAgent ?? null,
        ocurridoEn: new Date(),
      });
    },

    registrarUsuario(actorId, { id, rol, nombreVisible }) {
      return ejecutar("admin_registrar_usuario", {
        p_actor: actorId,
        p_id: id,
        p_rol_codigo: rol,
        p_nombre_visible: nombreVisible,
      });
    },

    cambiarUsuario(actorId, objetivoId, cambio: CambioCuenta) {
      return ejecutar("admin_aplicar_cambio_usuario", {
        p_actor: actorId,
        p_objetivo: objetivoId,
        p_rol_codigo: cambio.rol ?? null,
        p_activo: cambio.activo ?? null,
      });
    },

    revocarSesiones(actorId, objetivoId) {
      return ejecutar("admin_revocar_sesiones", { p_actor: actorId, p_objetivo: objetivoId });
    },

    async registrarRechazo(actorId, accion, recurso) {
      const { error } = await admin.rpc("admin_registrar_rechazo", {
        p_actor: actorId,
        p_accion: accion,
        p_recurso: recurso,
      });
      if (error) throw new Error(`auditar rechazo: ${error.message}`);
    },

    async listarUsuarios(pagina) {
      const desde = (pagina - 1) * TAMANO_PAGINA;
      const [{ data, count, error }, { data: cuentas, error: errorAuth }] = await Promise.all([
        admin
          .from("usuario")
          .select("id, nombre_visible, activo, rol:rol(codigo)", { count: "exact" })
          .order("nombre_visible")
          .range(desde, desde + TAMANO_PAGINA - 1),
        admin.auth.admin.listUsers({ page: 1, perPage: MAXIMO_CUENTAS_AUTH }),
      ]);
      if (error) throw new Error(`listar usuarios: ${error.message}`);
      if (errorAuth) throw new Error(`listar cuentas Auth: ${errorAuth.message}`);

      const correos = new Map(cuentas.users.map((cuenta) => [cuenta.id, cuenta.email ?? null]));
      const filas: UsuarioListado[] = [];
      for (const fila of data ?? []) {
        const rol = (fila.rol as unknown as { codigo: UserRole } | null)?.codigo;
        if (!rol) continue;
        filas.push({
          id: fila.id,
          nombreVisible: fila.nombre_visible,
          correo: correos.get(fila.id) ?? null,
          rol,
          activo: fila.activo,
        });
      }
      return { filas, total: count ?? 0, tamanoPagina: TAMANO_PAGINA };
    },
  };
}
