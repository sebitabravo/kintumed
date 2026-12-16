// Cambio de contraseña propio (CU-13 extendido). Sirve a todos los roles y también mientras la clave está vencida.
import type { APIRoute } from "astro";
import { redirigirAdmin, leerFormulario } from "@/lib/admin/respuesta";
import { esquemaCambioClave } from "@/lib/clave/politica";
import { cambiarClavePropia } from "@/lib/clave/servicio-cambio";
import { validarOrigenPeticion } from "@/lib/origen";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { direccionCliente } from "@/lib/supabase/auditoria";
import { crearPuertoCambioClave } from "@/lib/supabase/cambio-clave";
import { COOKIE_RECUPERACION } from "@/lib/supabase/sello-recuperacion";

const PAGINA_CAMBIO = "/cuenta/clave";
const CODIGOS_VALIDACION = new Set([
  "clave_actual_incorrecta",
  "clave_corta",
  "clave_larga",
  "confirmacion_distinta",
  "misma_clave",
]);

const redirigirCambio = (url: URL, aviso: string): Response => redirigirAdmin(url, PAGINA_CAMBIO, { aviso });

// Cambiar la contraseña cierra todas las sesiones activas y pide ingresar con la clave nueva (D-131, ASVS V3.3.1).
const irALogin = (aviso?: string): Response =>
  new Response(null, {
    status: 303,
    headers: { Location: aviso ? `/login?aviso=${encodeURIComponent(aviso)}` : "/login", "Cache-Control": "no-store" },
  });

export const POST: APIRoute = async (context) => {
  const { request, url, locals, cookies } = context;
  if (!validarOrigenPeticion(request, url)) return new Response(null, { status: 403 });
  const usuario = locals.user;
  if (!usuario) return irALogin();
  if (!usuario.email) return redirigirCambio(url, "error_interno");

  const lectura = await leerFormulario(request);
  if (!lectura.ok) return redirigirCambio(url, lectura.codigo);
  const validado = esquemaCambioClave.safeParse(lectura.datos);
  if (!validado.success) {
    const codigo = validado.error.issues[0]?.message ?? "";
    return redirigirCambio(url, CODIGOS_VALIDACION.has(codigo) ? codigo : "datos_invalidos");
  }

  try {
    const contextoAuditoria = {
      ip: direccionCliente(context),
      userAgent: request.headers.get("user-agent"),
    };
    const resultado = await cambiarClavePropia(
      crearPuertoCambioClave(crearClienteAdmin(), contextoAuditoria),
      { id: usuario.id, correo: usuario.email },
      validado.data,
    );
    if (!resultado.ok) return redirigirCambio(url, resultado.codigo);
    let sesionesRevocadas = true;
    try {
      const cierreGlobal = await locals.supabase?.auth.signOut({ scope: "global" });
      if (cierreGlobal?.error) throw cierreGlobal.error;
    } catch {
      sesionesRevocadas = false;
      await locals.supabase?.auth.signOut({ scope: "local" }).catch(() => undefined);
    }
    cookies?.delete(COOKIE_RECUPERACION, { path: "/" });
    return irALogin(sesionesRevocadas ? undefined : "sesiones_no_revocadas");
  } catch (error) {
    console.error("cambio_clave_fallo", error instanceof Error ? error.name : "desconocido");
    return redirigirCambio(url, "error_interno");
  }
};
