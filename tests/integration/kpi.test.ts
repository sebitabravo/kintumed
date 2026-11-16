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
  expect(porCodigo.get("KPI-S4")?.estado).toBe("informativo");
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
  const claveInactiva = claves?.find((c) => c.id === 11);
  expect(claveInactiva?.vigente).toBe(false);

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
