import type { APIRoute } from "astro";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mesChileDeIso } from "@/lib/kpi/filtros";
import { calcularKpis, type ResumenIndicadores } from "@/lib/kpi/indicadores";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { registrarAcceso } from "@/lib/supabase/auditoria";
import { cargarDatosKpi } from "@/lib/supabase/kpi";
import { authorize, json } from "./_auth";

function previousPeriod(now: Date) {
  const currentMonth = mesChileDeIso(now.toISOString());
  const lastDay = new Date(`${currentMonth}-01T00:00:00Z`);
  lastDay.setUTCDate(0);
  const hasta = lastDay.toISOString().slice(0, 10);
  const periodo = hasta.slice(0, 7);
  return { periodo, desde: `${periodo}-01`, hasta };
}

function aggregate({ kpis, desgloseDespachoPorClave, umbralRnf12 }: ResumenIndicadores) {
  return {
    umbralRnf12,
    kpis: kpis.map(({ codigo, estado, valorTexto, detalle, muestra, cumpleMeta }) => {
      // P1/P4 omiten el par parte/total si una celda es baja; su porcentaje también delataría la celda.
      if (detalle.includes("se omite por RNF-12")) {
        return { codigo, estado: "suprimido_rnf12", valorTexto: "Suprimido (RNF-12)", muestra: null, cumpleMeta: null };
      }
      return { codigo, estado, valorTexto, muestra, cumpleMeta };
    }),
    desgloseDespachoPorClave: desgloseDespachoPorClave.map(({ claveId, estado, conteo, p50Min, p90Min }) => ({
      claveId, estado, conteo, p50Min, p90Min,
    })),
  };
}

type SavedCut = { resumen: ReturnType<typeof aggregate>; generado_en: string };

async function readCut(admin: SupabaseClient, date: string): Promise<SavedCut | null> {
  const { data, error } = await admin.from("cierre_periodo")
    .select("resumen, generado_en").eq("periodo", date).maybeSingle<SavedCut>();
  if (error) throw error;
  return data;
}

export const GET: APIRoute = async ({ request }) => {
  const rejection = authorize(request);
  if (rejection) return rejection;

  try {
    const now = new Date();
    const { periodo, desde, hasta } = previousPeriod(now);
    const admin = crearClienteAdmin();
    let saved = await readCut(admin, desde);
    let yaCerrado = true;

    if (!saved) {
      const filtros = { desde, hasta };
      const result = await cargarDatosKpi(admin, filtros);
      if (!result.ok) return json(503, { error: "cierre_no_disponible" });

      const { data, error } = await admin.from("cierre_periodo").upsert({
        periodo: desde,
        resumen: aggregate(calcularKpis(result.datos, filtros)),
        generado_en: now.toISOString(),
      }, { onConflict: "periodo", ignoreDuplicates: true }).select("periodo");
      if (error) throw error;
      yaCerrado = data.length === 0;
      saved = await readCut(admin, desde);
    }

    if (!saved) return json(503, { error: "cierre_no_disponible" });
    const generadoEn = new Date(saved.generado_en);
    // La unicidad de auditoría permite recuperar un fallo entre ambas escrituras sin rehacer el corte.
    await registrarAcceso(admin, {
      usuarioId: null,
      accion: "cierre_mes",
      recurso: `/api/cron/cierre-mes/${periodo}`,
      resultado: "exito",
      ip: null,
      userAgent: null,
      ocurridoEn: generadoEn,
    });
    return json(200, { periodo, desde, hasta, generadoEn, yaCerrado, resumen: saved.resumen });
  } catch {
    return json(503, { error: "cierre_no_disponible" });
  }
};
