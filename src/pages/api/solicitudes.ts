import type { APIRoute } from "astro";
import { z } from "zod";
import { registrarSolicitud } from "@/actions/registrar-solicitud";
import { validarOrigenPeticion } from "@/lib/origen";
import { esquemaAltaSolicitud, puedeRegistrarSolicitud } from "@/lib/solicitud/alta";

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } });
const claveOperacion = z.uuidv4();

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) {
    return json(403, { error: "origen_invalido" });
  }

  // El middleware ya exige sesión para /api/solicitudes; esto es la segunda mitad de la autorización
  // doble y cubre llamadas directas al handler.
  const usuario = locals.user;
  if (!usuario) {
    return json(401, { error: "sesion_requerida" });
  }
  if (!puedeRegistrarSolicitud(usuario.rol)) {
    return json(403, { error: "rol_no_autorizado" });
  }

  const operacion = claveOperacion.safeParse(request.headers.get("Idempotency-Key"));
  if (!operacion.success) return json(400, { error: "clave_operacion_invalida" });

  let entrada: unknown;
  try {
    entrada = await request.json();
  } catch (error) {
    // Sin mensaje crudo: SyntaxError puede citar fragmentos del cuerpo pedido (PII potencial).
    const causa = error instanceof SyntaxError ? "sintaxis_json" : error instanceof Error ? error.name : "desconocida";
    console.error("cuerpo_json_ilegible", { causa });
    return json(400, { error: "datos_invalidos" });
  }

  const validado = esquemaAltaSolicitud.safeParse(entrada);
  if (!validado.success) {
    return json(400, { error: "datos_invalidos" });
  }

  const resultado = await registrarSolicitud(validado.data, locals.supabase, operacion.data);
  if (!resultado.ok) {
    return json(resultado.estado, { error: resultado.codigo, hallazgos: resultado.hallazgos });
  }
  return json(201, { ok: true, id: resultado.id, folio: resultado.folio });
};
