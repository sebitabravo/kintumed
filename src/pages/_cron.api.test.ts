import type { APIContext, APIRoute } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRequest } from "@/middleware";
import type { DatosKpiEntrada, EventoKpi } from "@/lib/kpi/indicadores";

const { from, cargarDatosKpi, crearClienteServidor } = vi.hoisted(() => ({
  from: vi.fn(),
  cargarDatosKpi: vi.fn(),
  crearClienteServidor: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: () => ({ from }) }));
vi.mock("@/lib/supabase/kpi", () => ({ cargarDatosKpi }));
vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor }));
vi.mock("@/lib/supabase/client", () => ({
  obtenerConfiguracionSupabase: () => ({ url: "https://supabase.example", anonKey: "anon-sintetica" }),
}));

const routes = import.meta.glob<{ GET: APIRoute }>(["./api/cron/keep-alive.ts", "./api/cron/cierre-mes.ts"]);
const SECRET = "secreto-sintetico-para-pruebas";
const BEFORE_CLOSE = new Date("2026-08-01T05:00:00.000Z");
const FILTERS = { desde: "2026-07-01", hasta: "2026-07-31" };
const PATIENT_CODE = "PAC-SINT-001";
const EVENT_ID = "00000000-0000-4000-8000-000000000011";

const event: EventoKpi = {
  id: EVENT_ID,
  agregado: "solicitud_traslado",
  agregadoId: "solicitud-sintetica",
  tipo: "rechazar",
  datos: { motivo: PATIENT_CODE },
  origen: "consola",
  ocurridoEn: "2026-07-15T14:00:00.000Z",
  recibidoEn: "2026-07-15T14:00:00.000Z",
};

const data = (events: EventoKpi[] = [event]): DatosKpiEntrada => ({
  claves: [{ id: 1, codigo: "1", descripcion: PATIENT_CODE }],
  solicitudes: [{ id: event.agregadoId, claveId: 1, recibidaEn: event.ocurridoEn }],
  atenciones: [],
  eventos: events,
  exportaciones: [],
});

type Cut = { periodo: string; resumen: unknown; generado_en?: string };
const cuts = new Map<string, Cut>();
const audit = new Map<string, unknown>();
const base = vi.fn();
const auth = vi.fn();
const insertAudit = vi.fn();

function context(path: string, authorization?: string): APIContext {
  const url = new URL(path, "http://localhost:4321");
  const headers = authorization ? { Authorization: authorization } : undefined;
  return { url, request: new Request(url, { headers }), locals: {} } as APIContext;
}

async function get(name: string, authorization?: string) {
  const load = routes[`./api/cron/${name}.ts`];
  if (!load) return new Response(null, { status: 404 });
  return (await load()).GET(context(`/api/cron/${name}`, authorization));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.setSystemTime(BEFORE_CLOSE);
  vi.stubGlobal("fetch", auth);
  cuts.clear();
  audit.clear();
  base.mockResolvedValue({ data: [], error: null });
  auth.mockImplementation(async () => new Response(null, { status: 200 }));
  cargarDatosKpi.mockResolvedValue({ ok: true, datos: data() });
  insertAudit.mockImplementation(async (row: { recurso: string }) => {
    if (audit.has(row.recurso)) {
      return { error: { code: "23505", message: 'duplicate key "auditoria_acceso_cierre_mes_uidx"' } };
    }
    audit.set(row.recurso, row);
    return { error: null };
  });
  from.mockImplementation((table: string) => {
    switch (table) {
      case "tipo_movil":
        return { select: () => ({ limit: () => ({ retry: () => ({ abortSignal: base }) }) }) };
      case "auditoria_acceso":
        return { insert: insertAudit };
      case "cierre_periodo":
        return {
          select: () => ({
            eq: (_column: string, period: string) => ({
              maybeSingle: async () => ({ data: cuts.get(period) ?? null, error: null }),
            }),
          }),
          upsert: (row: Cut, options: unknown) => ({
            select: async () => {
              expect(options).toEqual({ onConflict: "periodo", ignoreDuplicates: true });
              if (cuts.has(row.periodo)) return { data: [], error: null };
              cuts.set(row.periodo, row);
              return { data: [{ periodo: row.periodo }], error: null };
            },
          }),
        };
      default:
        throw new Error("Tabla inesperada");
    }
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe.each(["keep-alive", "cierre-mes"])("GET /api/cron/%s", (name) => {
  it.each([undefined, "Bearer incorrecto"])("devuelve 401 con autorización %s", async (authorization) => {
    const response = await get(name, authorization);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "cron_no_autorizado" });
    expect(from).not.toHaveBeenCalled();
    expect(auth).not.toHaveBeenCalled();
    expect(cargarDatosKpi).not.toHaveBeenCalled();
  });

  it("falla cerrado en producción si falta CRON_SECRET", async () => {
    vi.stubEnv("PROD", true);
    vi.stubEnv("CRON_SECRET", undefined);
    const response = await get(name, `Bearer ${SECRET}`);
    expect(response.status).toBe(401);
    expect(from).not.toHaveBeenCalled();
    expect(auth).not.toHaveBeenCalled();
    expect(cargarDatosKpi).not.toHaveBeenCalled();
  });

  it("permite el cron sin consultar sesión y conserva las cabeceras de seguridad", async () => {
    const next = vi.fn(async () => new Response());
    const response = await onRequest(context(`/api/cron/${name}`), next);
    expect(crearClienteServidor).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
    expect(response && response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});

it("solo exceptúa las dos rutas exactas del cron", async () => {
  crearClienteServidor.mockReturnValue({ auth: { getUser: async () => ({ data: { user: null }, error: null }) } });
  const next = vi.fn();
  const response = await onRequest(context("/api/cron/cierre-mes/extra"), next);
  expect(crearClienteServidor).toHaveBeenCalledOnce();
  expect(next).not.toHaveBeenCalled();
  expect(response && response.status).toBe(401);
  expect(response && await response.json()).toEqual({ error: "sesion_requerida" });
});

describe("keep-alive autenticado", () => {
  it("devuelve el mismo resumen de salud sin hacer un fetch a Astro", async () => {
    const response = await get("keep-alive", `Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ estado: "ok", componentes: { base: "ok", auth: "ok" } });
    expect(auth).toHaveBeenCalledExactlyOnceWith(new URL("https://supabase.example/auth/v1/health"), expect.anything());
  });

  it("devuelve 503 con componentes y sin detalles internos si falla la salud", async () => {
    base.mockRejectedValue(new Error("diagnóstico reservado"));
    const response = await get("keep-alive", `Bearer ${SECRET}`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ estado: "degradado", componentes: { base: "degradado", auth: "ok" } });
  });
});

async function closePeriod() {
  const response = await get("cierre-mes", `Bearer ${SECRET}`);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return response.json();
}

function expectOneAudit() {
  expect([...audit.values()]).toEqual([{
    usuario_id: null,
    accion: "cierre_mes",
    recurso: "/api/cron/cierre-mes/2026-07",
    resultado: "exito",
    ip: null,
    user_agent: null,
    ocurrido_en: BEFORE_CLOSE.toISOString(),
  }]);
}

describe("cierre-mes autenticado", () => {
  it("guarda el mes anterior y no vuelve a calcular aun si cambian los datos", async () => {
    const first = await closePeriod();
    expect(first).toMatchObject({ periodo: "2026-07", ...FILTERS, yaCerrado: false });
    expect(cargarDatosKpi).toHaveBeenCalledExactlyOnceWith(expect.anything(), FILTERS);

    cargarDatosKpi.mockResolvedValue({ ok: true, datos: data([]) });
    vi.setSystemTime(new Date("2026-08-02T05:00:00.000Z"));
    expect(await closePeriod()).toEqual({ ...first, yaCerrado: true });
    expect(cargarDatosKpi).toHaveBeenCalledOnce();
    expect(cuts.size).toBe(1);
    expectOneAudit();
  });

  it("dos corridas concurrentes devuelven el corte ganador, con un solo registro de auditoría", async () => {
    cargarDatosKpi
      .mockResolvedValueOnce({ ok: true, datos: data() })
      .mockResolvedValueOnce({ ok: true, datos: data([]) });
    const attempts = await Promise.all([closePeriod(), closePeriod()]);
    expect(cargarDatosKpi).toHaveBeenCalledTimes(2);
    const first = attempts.find((body) => body.yaCerrado === false);
    expect(first).toBeDefined();
    expect(attempts.find((body) => body.yaCerrado === true)).toEqual({ ...first, yaCerrado: true });
    expect(cuts.size).toBe(1);
    expectOneAudit();
  });

  it("repara un fallo transitorio de auditoría sin recalcular ni divulgar el error", async () => {
    insertAudit.mockResolvedValueOnce({ error: { code: "XX000", message: PATIENT_CODE } });
    const response = await get("cierre-mes", `Bearer ${SECRET}`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "cierre_no_disponible" });
    expect(audit.size).toBe(0);
    expect(cuts.size).toBe(1);
    expect(await closePeriod()).toMatchObject({ yaCerrado: true });
    expect(cargarDatosKpi).toHaveBeenCalledOnce();
    expectOneAudit();
  });

  it("solo guarda y publica agregados; oculta hasta el porcentaje si delata un subgrupo menor que cinco", async () => {
    const events = [...Array.from({ length: 5 }, () => event), { ...event, datos: null }];
    cargarDatosKpi.mockResolvedValue({ ok: true, datos: data(events) });
    const body = await closePeriod();
    expect(body.resumen.kpis).toContainEqual({
      codigo: "KPI-P4", estado: "suprimido_rnf12", valorTexto: "Oculto por privacidad", muestra: null, cumpleMeta: null,
    });
    expect(body.resumen.desgloseDespachoPorClave).toEqual([
      { claveId: 1, estado: "sin_datos", conteo: 0, p50Min: null, p90Min: null },
    ]);
    expect(cuts.get(FILTERS.desde)?.resumen).toEqual(body.resumen);
    for (const forbidden of [EVENT_ID, PATIENT_CODE, event.agregadoId, "agregadoId", "usuario_id", "83,3"]) {
      expect(JSON.stringify(body)).not.toContain(forbidden);
    }
  });
});
