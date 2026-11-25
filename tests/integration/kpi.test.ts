import { afterAll, beforeAll, expect, test } from "vitest";
import { createClient } from "@supabase/supabase-js";
import {
  aplicarMigraciones,
  assertSetupReady,
  crearSesionSintetica,
  crearUsuariosSinteticos,
  fixtures,
  LOCAL_ANON_KEY,
  LOCAL_API_URL,
  limpiar,
  pool,
} from "./_bootstrap";
import { cargarClavesKpi, cargarDatosKpi } from "../../src/lib/supabase/kpi";
import { calcularKpis } from "../../src/lib/kpi/indicadores";

let setupError: unknown;

beforeAll(async () => {
  try {
    await aplicarMigraciones();
    await crearUsuariosSinteticos();
  } catch (error) {
    setupError = error;
  }
});

afterAll(async () => {
  try {
    await limpiar();
  } finally {
    await pool.end();
  }
});

test("jefatura calcula los 12 KPI desde los eventos reales de la semilla sin PII", async () => {
  assertSetupReady(setupError);
  const token = await crearSesionSintetica("jefatura");
  const supabase = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const carga = await cargarDatosKpi(supabase, {});
  expect(carga.ok).toBe(true);
  if (!carga.ok) throw new Error("Falló la lectura de KPI con sesión de jefatura.");

  const resumen = calcularKpis(carga.datos, {});
  expect(resumen.kpis).toHaveLength(12);

  const porCodigo = new Map(resumen.kpis.map((k) => [k.codigo, k]));
  expect(porCodigo.get("KPI-P1")).toMatchObject({
    estado: "medido",
    valorTexto: "100,0 %",
    cumpleMeta: true,
    muestra: 20,
  });
  expect(porCodigo.get("KPI-P4")?.estado).toBe("medido");
  expect(porCodigo.get("KPI-P4")?.muestra).toBeGreaterThanOrEqual(5);
  expect(porCodigo.get("KPI-P5")?.estado).toBe("medido");
  // Los hitos PWA de la semilla no se repiten y se reciben 60 s después de ocurrir.
  const s4 = porCodigo.get("KPI-S4");
  expect(s4).toMatchObject({
    estado: "informativo",
    valorTexto: "p95 60,0 s · 0 dup.",
    cumpleMeta: null,
  });
  expect(s4?.detalle).toContain("0 duplicados, p95 60 s");
  expect(s4?.detalle).toContain("el sistema no registra un evento de reconexión");
  expect(porCodigo.get("KPI-S5")?.estado).toBe("fuente_externa");
  expect(JSON.stringify(resumen)).not.toMatch(/PAC-\d+/);
});

test("cargarClavesKpi expone vigencia y cargarDatosKpi aísla por claveId", async () => {
  assertSetupReady(setupError);
  const token = await crearSesionSintetica("jefatura");
  const supabase = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const claves = await cargarClavesKpi(supabase);
  expect(claves).not.toBeNull();
  expect(claves?.find((c) => c.id === 11)?.vigente).toBe(true);
  for (const id of [3, 5, 8]) {
    expect(claves?.find((c) => c.id === id)?.vigente, `clave ${id}`).toBe(false);
  }

  const claveActiva = claves!.find((c) => c.vigente !== false)!;
  const filtrada = await cargarDatosKpi(supabase, { claveId: claveActiva.id });
  expect(filtrada.ok).toBe(true);
  if (!filtrada.ok) throw new Error("Falló la lectura filtrada por claveId.");

  expect(filtrada.datos.solicitudes.length).toBeGreaterThan(0);
  expect(filtrada.datos.solicitudes.every((s) => s.claveId === claveActiva.id)).toBe(true);
  const resumenFiltrado = calcularKpis(filtrada.datos, { claveId: claveActiva.id });
  const desgloseMedido = resumenFiltrado.desgloseDespachoPorClave.filter((f) => f.estado !== "sin_datos");
  expect(desgloseMedido).toHaveLength(1);
  expect(desgloseMedido[0]?.claveId).toBe(claveActiva.id);
});

test("tripulación no puede leer la tabla global de eventos para calcular KPIs", async () => {
  assertSetupReady(setupError);
  const token = await crearSesionSintetica("tripulacion");
  const supabase = createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const carga = await cargarDatosKpi(supabase, {});
  expect(carga.ok).toBe(true);
  if (carga.ok) {
    // Tripulación solo ve su solicitud asignada por RLS, nunca la tabla global de eventos ni exportaciones.
    expect(carga.datos.solicitudes.map((s) => s.id)).toEqual([fixtures.requestIds[0]]);
    expect(carga.datos.eventos).toHaveLength(0);
    expect(carga.datos.exportaciones).toHaveLength(0);
    expect(carga.datos.entregasAtencionIds ?? []).toHaveLength(0);
  }
});

async function clienteConRol(rol: Parameters<typeof crearSesionSintetica>[0]) {
  const token = await crearSesionSintetica(rol);
  return createClient(LOCAL_API_URL, LOCAL_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

const ids = (filas: readonly { id: string }[]) => filas.map((f) => f.id);

test("claveId acota solicitudes, atenciones, eventos y la muestra de P1 y P4 a la clave", async () => {
  assertSetupReady(setupError);
  const supabase = await clienteConRol("jefatura");

  const completa = await cargarDatosKpi(supabase, {});
  if (!completa.ok) throw new Error("Falló la lectura completa de KPI.");
  const resumenCompleto = new Map(calcularKpis(completa.datos, {}).kpis.map((k) => [k.codigo, k]));

  // Una clave con P1 y P4 publicables, para comparar `muestra` sin que la supresión RNF-12 la oculte.
  let elegida: { claveId: number; datos: typeof completa.datos; kpis: Map<string, { muestra: number | null }> } | null = null;
  for (const claveId of new Set(completa.datos.solicitudes.map((s) => s.claveId))) {
    const filtrada = await cargarDatosKpi(supabase, { claveId });
    if (!filtrada.ok) throw new Error(`Falló la lectura filtrada por claveId ${claveId}.`);
    const kpis = new Map(calcularKpis(filtrada.datos, { claveId }).kpis.map((k) => [k.codigo, k]));
    if (kpis.get("KPI-P1")?.estado === "medido" && kpis.get("KPI-P4")?.estado === "medido") {
      elegida = { claveId, datos: filtrada.datos, kpis };
      break;
    }
  }
  expect(elegida, "la semilla debe tener una clave con P1 y P4 publicables").not.toBeNull();
  const { claveId, datos, kpis } = elegida!;

  const solicitudIds = new Set(
    completa.datos.solicitudes.filter((s) => s.claveId === claveId).map((s) => s.id),
  );
  const atencionIds = new Set(
    completa.datos.atenciones.filter((a) => solicitudIds.has(a.solicitudId)).map((a) => a.id),
  );
  const pertenece = (e: { agregadoId: string }) => solicitudIds.has(e.agregadoId) || atencionIds.has(e.agregadoId);

  expect(new Set(ids(datos.solicitudes))).toEqual(solicitudIds);
  expect(new Set(ids(datos.atenciones))).toEqual(atencionIds);
  expect(ids(datos.eventos).sort()).toEqual(ids(completa.datos.eventos.filter(pertenece)).sort());
  expect(datos.eventos.length).toBeLessThan(completa.datos.eventos.length);
  expect((datos.entregasAtencionIds ?? []).every((id) => atencionIds.has(id))).toBe(true);

  for (const codigo of ["KPI-P1", "KPI-P4"] as const) {
    const conFiltro = kpis.get(codigo)?.muestra;
    const sinFiltro = resumenCompleto.get(codigo)?.muestra;
    expect(conFiltro, codigo).toBeGreaterThan(0);
    expect(conFiltro, codigo).toBeLessThan(sinFiltro!);
  }
});

test("la paginación keyset con lotes chicos devuelve los mismos eventos que la base, sin duplicados ni faltantes", async () => {
  assertSetupReady(setupError);
  const supabase = await clienteConRol("jefatura");

  const esperados = await pool.query<{ id: string }>(
    "SELECT id FROM public.evento ORDER BY ocurrido_en ASC, id ASC",
  );
  expect(esperados.rowCount).toBeGreaterThan(50);
  const empates = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM (SELECT 1 FROM public.evento GROUP BY ocurrido_en HAVING count(*) > 1) t",
  );
  expect(empates.rows[0]!.n, "la semilla debe tener eventos con el mismo ocurrido_en").toBeGreaterThan(0);

  const esperadosIds = esperados.rows.map((r) => r.id);
  for (const tamanoLote of [7, 41]) {
    const paginada = await cargarDatosKpi(supabase, {}, { tamanoLote });
    if (!paginada.ok) throw new Error(`Falló la lectura con lotes de ${tamanoLote}.`);
    const leidos = ids(paginada.datos.eventos);
    expect(new Set(leidos).size, `duplicados con lote ${tamanoLote}`).toBe(leidos.length);
    expect(leidos, `lote ${tamanoLote}`).toEqual(esperadosIds);
  }
});

test("la paginación con lotes chicos no cambia el resultado filtrado por claveId", async () => {
  assertSetupReady(setupError);
  const supabase = await clienteConRol("jefatura");

  const completa = await cargarDatosKpi(supabase, {});
  if (!completa.ok) throw new Error("Falló la lectura completa de KPI.");
  const claveId = completa.datos.solicitudes[0]!.claveId;

  const referencia = await cargarDatosKpi(supabase, { claveId });
  const paginada = await cargarDatosKpi(supabase, { claveId }, { tamanoLote: 9 });
  if (!referencia.ok || !paginada.ok) throw new Error("Falló la lectura filtrada por claveId.");

  expect(ids(paginada.datos.eventos)).toEqual(ids(referencia.datos.eventos));
  expect(ids(paginada.datos.solicitudes)).toEqual(ids(referencia.datos.solicitudes));
  expect(ids(paginada.datos.atenciones)).toEqual(ids(referencia.datos.atenciones));
  expect(paginada.datos.entregasAtencionIds).toEqual(referencia.datos.entregasAtencionIds);
  expect(calcularKpis(paginada.datos, { claveId })).toEqual(calcularKpis(referencia.datos, { claveId }));
});
