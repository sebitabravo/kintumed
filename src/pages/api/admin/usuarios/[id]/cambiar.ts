// Cambio de rol o de estado activo desde /admin/usuarios (CU-13). Auditado por el servicio.
import type { APIRoute } from "astro";
import { z } from "zod";
import { validarOrigenPeticion } from "@/lib/origen";
import { esquemaCambioCuenta, type CambioCuenta } from "@/lib/admin/usuarios";
import { cambiarCuenta } from "@/lib/admin/servicio-usuarios";
import { exigirAdminConMfa, leerFormulario, redirigirAdminUsuarios } from "@/lib/admin/respuesta";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { direccionCliente } from "@/lib/supabase/auditoria";
import { crearPuertoAdminUsuarios } from "@/lib/supabase/admin-usuarios";

export const POST: APIRoute = async (context) => {
  const { request, url, locals, params } = context;
  if (!validarOrigenPeticion(request, url)) return new Response(null, { status: 403 });
  const autorizado = exigirAdminConMfa(locals);
  if (!autorizado.ok) return autorizado.respuesta;
  const usuario = autorizado.usuario;

  const idValido = z.uuid().safeParse(params.id);
  if (!idValido.success) return redirigirAdminUsuarios(url, "datos_invalidos");

  const lectura = await leerFormulario(request);
  if (!lectura.ok) return redirigirAdminUsuarios(url, lectura.codigo);
  const formulario = lectura.datos;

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
      crearPuertoAdminUsuarios(crearClienteAdmin(), {
        ip: direccionCliente(context),
        userAgent: request.headers.get("user-agent"),
      }),
      usuario.id,
      idValido.data,
      validado.data,
    );
    return redirigirAdminUsuarios(url, resultado.ok ? "cambio_guardado" : resultado.codigo);
  } catch {
    return redirigirAdminUsuarios(url, "error_interno");
  }
};
