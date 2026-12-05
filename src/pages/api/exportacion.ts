// Exportación estadística agregada (KIN-027, CU-12). Genera archivos y registra hash en BD.
import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { leerFormularioAcotado } from "@/lib/cuerpo";
import {
  agregarConteosPorMes,
  contarFilasDatos,
  evaluarPlazoEntrega,
  hashContenido,
  serializarCsv,
  validarFormatoExportacion,
  validarRangoExportacion,
} from "@/lib/exportacion/agregar";
import { puedeAccederExportacion, puedeGenerarExportacion } from "@/lib/exportacion/roles";
import { serializarXlsx } from "@/lib/exportacion/xlsx";
import {
  cargarOrigenExportacion,
  listarExportaciones,
  registrarExportacion,
} from "@/lib/supabase/exportacion";

const ESTADO_POR_ERROR_DE_REGISTRO: Record<string, number> = {
  rol_no_autorizado: 403,
  rango_invalido: 422,
  formato_invalido: 422,
  datos_invalidos: 422,
};

const json = (estado: number, cuerpo: unknown, cabeceras?: Record<string, string>): Response =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      Pragma: "no-cache",
      ...cabeceras,
    },
  });

export const GET: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });

  const usuario = locals.user;
  if (!usuario) return json(401, { error: "sesion_requerida" });
  if (!puedeAccederExportacion(usuario.rol)) return json(403, { error: "rol_no_autorizado" });

  if (["desde", "hasta", "formato"].some((campo) => url.searchParams.has(campo))) {
    return json(405, { error: "metodo_no_permitido" }, { Allow: "POST" });
  }
  const registros = await listarExportaciones(locals.supabase);
  if (registros === null) return json(500, { error: "error_interno" });
  return json(200, { exportaciones: registros });
};

export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });
  const usuario = locals.user;
  if (!usuario) return json(401, { error: "sesion_requerida" });
  if (!puedeGenerarExportacion(usuario.rol)) return json(403, { error: "rol_no_autorizado" });

  const lectura = await leerFormularioAcotado(request);
  if (!lectura.ok && lectura.codigo === "cuerpo_demasiado_grande") return json(413, { error: lectura.codigo });
  const formulario = lectura.ok ? lectura.formulario : null;
  const desde = formulario?.get("desde");
  const hasta = formulario?.get("hasta");
  const formatoRaw = formulario?.get("formato");
  if (typeof desde !== "string" || typeof hasta !== "string" || typeof formatoRaw !== "string") {
    return json(422, { error: "datos_invalidos" });
  }

  const rango = validarRangoExportacion(desde, hasta);
  if (!rango.ok) return json(422, { error: "datos_invalidos", campos: rango.campos });

  const formato = validarFormatoExportacion(formatoRaw);
  if (!formato) return json(422, { error: "datos_invalidos", campos: [{ campo: "formato", mensaje: "formato_invalido" }] });

  const origen = await cargarOrigenExportacion(locals.supabase, rango.desde, rango.hasta);
  if (!origen.ok) return json(500, { error: "error_interno" });

  const hojas = agregarConteosPorMes(origen.filas, rango.desde, rango.hasta);
  const filas = contarFilasDatos(hojas);

  const cuerpo =
    formato === "csv"
      ? new TextEncoder().encode(serializarCsv(hojas))
      : serializarXlsx(hojas);
  const hash = hashContenido(cuerpo);
  const generadoEn = new Date();

  const registro = await registrarExportacion(usuario.id, {
    desde: rango.desde,
    hasta: rango.hasta,
    formato,
    filas,
    hashSha256: hash,
  }).catch(() => ({ ok: false as const, codigo: "error_interno" }));
  if (!registro.ok) {
    return json(ESTADO_POR_ERROR_DE_REGISTRO[registro.codigo] ?? 500, { error: registro.codigo });
  }

  const nombre = `exportacion-${rango.desde}_${rango.hasta}.${formato}`;
  const tipo =
    formato === "csv"
      ? "text/csv; charset=utf-8"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  return new Response(Buffer.from(cuerpo), {
    status: 200,
    headers: {
      "Content-Type": tipo,
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "X-Exportacion-Hash": hash,
      "X-Exportacion-Id": registro.id,
      "X-Exportacion-Dias-Habiles": String(evaluarPlazoEntrega(rango.hasta, generadoEn).diasHabiles),
      "Cache-Control": "private, no-store",
      Pragma: "no-cache",
    },
  });
};
