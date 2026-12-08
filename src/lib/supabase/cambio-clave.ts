// Adaptador Supabase del cambio de contraseña propio (src/lib/clave/servicio-cambio.ts). Requiere service_role.
import type { SupabaseClient } from "@supabase/supabase-js";
import { fijarMarcaCambioClave } from "@/lib/clave/exigencia";
import type { PuertoCambioClave } from "@/lib/clave/servicio-cambio";
import { claveCuenta } from "@/lib/login";
import { registrarAcceso } from "./auditoria";
import { confirmarExitoLogin, reservarIntentoLogin } from "./bloqueo";
import { crearClienteSinSesion } from "./client";
import { leerClaveHmacAuditoria } from "./mfa";

// Lectura previa: GoTrue puede reemplazar app_metadata completo, y el rol vive ahí (trigger 00004).
export async function fijarClaveConMarca(
  admin: SupabaseClient,
  usuarioId: string,
  clave: string,
  debeCambiar: boolean,
): Promise<{ ok: true } | { ok: false; codigoAuth?: string }> {
  const { data, error: errorLectura } = await admin.auth.admin.getUserById(usuarioId);
  if (errorLectura) return { ok: false };
  const { error } = await admin.auth.admin.updateUserById(usuarioId, {
    password: clave,
    app_metadata: fijarMarcaCambioClave(data.user.app_metadata, debeCambiar),
  });
  return error ? { ok: false, codigoAuth: error.code } : { ok: true };
}

const CODIGOS_CLAVE: Record<string, string> = {
  weak_password: "clave_debil",
  same_password: "clave_igual_anterior",
};

function recursoCuenta(correo: string): string {
  const claveHmac = leerClaveHmacAuditoria();
  if (!claveHmac) throw new Error("falta AUDIT_HMAC_KEY");
  return claveCuenta(correo, claveHmac);
}

export interface ContextoAuditoriaPeticion {
  ip?: string | null;
  userAgent?: string | null;
}

export function crearPuertoCambioClave(
  admin: SupabaseClient,
  contexto?: ContextoAuditoriaPeticion,
): PuertoCambioClave {
  return {
    reservarIntento: (correo) => reservarIntentoLogin(admin, recursoCuenta(correo), new Date()),

    confirmarIntento: (correo) => confirmarExitoLogin(admin, recursoCuenta(correo)),

    async verificarClaveActual(correo, claveActual) {
      // Sin sesión persistida: verifica la clave actual sin reemplazar las cookies de la petición.
      const cliente = crearClienteSinSesion();
      const { error } = await cliente.auth.signInWithPassword({ email: correo, password: claveActual });
      if (error) {
        if (error.code === "invalid_credentials") return false;
        throw new Error(`verificar clave actual: ${error.code ?? "desconocido"}`);
      }
      // La sesión de verificación no debe quedar abierta en Auth.
      await cliente.auth.signOut({ scope: "local" });
      return true;
    },

    async fijarClavePropia(usuarioId, claveNueva) {
      const fijada = await fijarClaveConMarca(admin, usuarioId, claveNueva, false);
      if (fijada.ok) return fijada;
      return { ok: false, codigo: (fijada.codigoAuth && CODIGOS_CLAVE[fijada.codigoAuth]) ?? "error_interno" };
    },

    async registrarAuditoria(usuarioId, resultado) {
      await registrarAcceso(admin, {
        usuarioId,
        accion: "usuario_clave_cambiada",
        recurso: `usuario:${usuarioId}`,
        resultado,
        ip: contexto?.ip ?? null,
        userAgent: contexto?.userAgent ?? null,
        ocurridoEn: new Date(),
      });
    },
  };
}
