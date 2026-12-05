// Alta de cuenta desde /admin/usuarios (CU-13). El servicio revalida al admin vigente en BD.
import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { esquemaCrearCuenta } from "@/lib/admin/usuarios";
import { crearCuenta } from "@/lib/admin/servicio-usuarios";
import { leerFormulario, redirigirAdminUsuarios } from "@/lib/admin/respuesta";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoAdminUsuarios } from "@/lib/supabase/admin-usuarios";

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return new Response(null, { status: 403 });
  if (!locals.user) return new Response(null, { status: 303, headers: { Location: "/login" } });

  const lectura = await leerFormulario(request);
  if (!lectura.ok) return redirigirAdminUsuarios(url, lectura.codigo);
  const validado = esquemaCrearCuenta.safeParse(lectura.datos);
  if (!validado.success) return redirigirAdminUsuarios(url, "datos_invalidos");

  try {
    const resultado = await crearCuenta(crearPuertoAdminUsuarios(crearClienteAdmin()), locals.user.id, validado.data);
    return redirigirAdminUsuarios(url, resultado.ok ? "cuenta_creada" : resultado.codigo);
  } catch {
    return redirigirAdminUsuarios(url, "error_interno");
  }
};
