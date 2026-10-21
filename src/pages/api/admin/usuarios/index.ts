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

  let formulario: Record<string, string>;
  try {
    formulario = await leerFormulario(request);
  } catch {
    return redirigirAdminUsuarios(url, "datos_invalidos");
  }
  const validado = esquemaCrearCuenta.safeParse(formulario);
  if (!validado.success) return redirigirAdminUsuarios(url, "datos_invalidos");

  try {
    const resultado = await crearCuenta(crearPuertoAdminUsuarios(crearClienteAdmin()), locals.user.id, validado.data);
    return redirigirAdminUsuarios(url, resultado.ok ? "cuenta_creada" : resultado.codigo);
  } catch {
    return redirigirAdminUsuarios(url, "error_interno");
  }
};
