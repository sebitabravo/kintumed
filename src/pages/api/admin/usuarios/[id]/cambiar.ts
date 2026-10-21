// Cambio de rol o de estado activo desde /admin/usuarios (CU-13). Auditado por el servicio.
import type { APIRoute } from "astro";
import { z } from "zod";
import { validarOrigenPeticion } from "@/lib/origen";
import { esquemaCambioCuenta, type CambioCuenta } from "@/lib/admin/usuarios";
import { cambiarCuenta } from "@/lib/admin/servicio-usuarios";
import { leerFormulario, redirigirAdminUsuarios } from "@/lib/admin/respuesta";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoAdminUsuarios } from "@/lib/supabase/admin-usuarios";

export const POST: APIRoute = async ({ request, url, locals, params }) => {
  if (!validarOrigenPeticion(request, url)) return new Response(null, { status: 403 });
  if (!locals.user) return new Response(null, { status: 303, headers: { Location: "/login" } });

  const idValido = z.uuid().safeParse(params.id);
  if (!idValido.success) return redirigirAdminUsuarios(url, "datos_invalidos");

  let formulario: Record<string, string>;
  try {
    formulario = await leerFormulario(request);
  } catch {
    return redirigirAdminUsuarios(url, "datos_invalidos");
  }

  const activo = formulario.activo;
  if (activo !== undefined && !["", "true", "false"].includes(activo)) {
    return redirigirAdminUsuarios(url, "datos_invalidos");
  }
  const cambio: CambioCuenta = {
    ...(formulario.rol ? { rol: formulario.rol as CambioCuenta["rol"] } : {}),
    ...(activo === "true" || activo === "false" ? { activo: activo === "true" } : {}),
  };
  const validado = esquemaCambioCuenta.safeParse(cambio);
  if (!validado.success) {
    const sinCambios = Object.keys(cambio).length === 0;
    return redirigirAdminUsuarios(url, sinCambios ? "sin_cambios" : "datos_invalidos");
  }

  try {
    const resultado = await cambiarCuenta(
      crearPuertoAdminUsuarios(crearClienteAdmin()),
      locals.user.id,
      idValido.data,
      validado.data,
    );
    return redirigirAdminUsuarios(url, resultado.ok ? "cambio_guardado" : resultado.codigo);
  } catch {
    return redirigirAdminUsuarios(url, "error_interno");
  }
};
