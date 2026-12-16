// Revocación de sesiones de una cuenta desde /admin/usuarios (CU-13, D5).
import type { APIRoute } from "astro";
import { z } from "zod";
import { validarOrigenPeticion } from "@/lib/origen";
import { revocarSesionesCuenta } from "@/lib/admin/servicio-usuarios";
import { exigirAdminConMfa, redirigirAdminUsuarios } from "@/lib/admin/respuesta";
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

  try {
    const resultado = await revocarSesionesCuenta(
      crearPuertoAdminUsuarios(crearClienteAdmin(), {
        ip: direccionCliente(context),
        userAgent: request.headers.get("user-agent"),
      }),
      usuario.id,
      idValido.data,
    );
    return redirigirAdminUsuarios(url, resultado.ok ? "sesiones_revocadas" : resultado.codigo);
  } catch {
    return redirigirAdminUsuarios(url, "error_interno");
  }
};
