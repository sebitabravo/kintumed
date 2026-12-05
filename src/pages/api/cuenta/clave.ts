// Cambio de contraseña propio (CU-13 extendido). Sirve a todos los roles y también mientras la clave está vencida.
import type { APIRoute } from "astro";
import { redirigirAdmin, leerFormulario } from "@/lib/admin/respuesta";
import { esquemaCambioClave } from "@/lib/clave/politica";
import { cambiarClavePropia } from "@/lib/clave/servicio-cambio";
import { validarOrigenPeticion } from "@/lib/origen";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoCambioClave } from "@/lib/supabase/cambio-clave";

const PAGINA_CAMBIO = "/cuenta/clave";
const CODIGOS_VALIDACION = new Set([
  "clave_actual_incorrecta",
  "clave_corta",
  "clave_larga",
  "confirmacion_distinta",
  "misma_clave",
]);

const redirigirCambio = (url: URL, aviso: string): Response => redirigirAdmin(url, PAGINA_CAMBIO, { aviso });

// El inicio de sesión posterior envía a cada rol a su pantalla (middleware, /login autenticado).
const irALogin = (): Response => new Response(null, { status: 303, headers: { Location: "/login" } });

export const POST: APIRoute = async ({ request, url, locals }) => {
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
    const resultado = await cambiarClavePropia(
      crearPuertoCambioClave(crearClienteAdmin()),
      { id: usuario.id, correo: usuario.email },
      validado.data,
    );
    return resultado.ok ? irALogin() : redirigirCambio(url, resultado.codigo);
  } catch (error) {
    console.error("cambio_clave_fallo", error instanceof Error ? error.name : "desconocido");
    return redirigirCambio(url, "error_interno");
  }
};
