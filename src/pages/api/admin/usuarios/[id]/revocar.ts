// Revocación de sesiones de una cuenta desde /admin/usuarios (CU-13, D5).
import type { APIRoute } from "astro";
import { z } from "zod";
import { validarOrigenPeticion } from "@/lib/origen";
import { revocarSesionesCuenta } from "@/lib/admin/servicio-usuarios";
import { redirigirAdminUsuarios } from "@/lib/admin/respuesta";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearPuertoAdminUsuarios } from "@/lib/supabase/admin-usuarios";

export const POST: APIRoute = async ({ request, url, locals, params }) => {
  if (!validarOrigenPeticion(request, url)) return new Response(null, { status: 403 });
  if (!locals.user) return new Response(null, { status: 303, headers: { Location: "/login" } });

  const idValido = z.uuid().safeParse(params.id);
  if (!idValido.success) return redirigirAdminUsuarios(url, "datos_invalidos");

  try {
    const resultado = await revocarSesionesCuenta(
      crearPuertoAdminUsuarios(crearClienteAdmin()),
      locals.user.id,
      idValido.data,
    );
    return redirigirAdminUsuarios(url, resultado.ok ? "sesiones_revocadas" : resultado.codigo);
  } catch {
    return redirigirAdminUsuarios(url, "error_interno");
  }
};
