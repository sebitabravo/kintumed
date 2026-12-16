import { describe, expect, it } from "vitest";
import {
  calcularKpis,
  type AtencionKpi,
  type EventoKpi,
  type SolicitudKpi,
} from "./indicadores";

const HITOS_9 = [
  "hito_despacho",
  "hito_salida",
  "hito_recepcion",
  "hito_transporte",
  "hito_llegada",
  "hito_entrega",
  "hito_regreso",
  "hito_en_base",
  "hito_disponible",
] as const;

function construirFixtureBase() {
  const solicitudes: SolicitudKpi[] = [];
  const atenciones: AtencionKpi[] = [];
  const eventos: EventoKpi[] = [];

  for (let i = 1; i <= 10; i++) {
    const sufijo = String(i).padStart(2, "0");
    const sId = `00000000-0000-4000-8000-0000000001${sufijo}`;
    const aId = `00000000-0000-4000-8000-0000000002${sufijo}`;
    const mes = i <= 5 ? "2026-10" : "2026-11";
    const dia = sufijo;
    const recibida = `${mes}-${dia}T10:00:00.000Z`;
    const despachoMin = i <= 5 ? 20 : 10;
    const despacho = `${mes}-${dia}T10:${String(despachoMin).padStart(2, "0")}:00.000Z`;

    solicitudes.push({ id: sId, claveId: 6, recibidaEn: recibida });
    atenciones.push({ id: aId, solicitudId: sId });
    eventos.push({
      id: `e-reg-${i}`,
      agregado: "solicitud_traslado",
      agregadoId: sId,
      tipo: "registrar",
      datos: null,
      origen: "web",
      ocurridoEn: recibida,
      recibidoEn: recibida,
    });

    HITOS_9.forEach((hito, idx) => {
      const ocurrido =
        hito === "hito_despacho"
          ? despacho
          : `${mes}-${dia}T11:${String(idx).padStart(2, "0")}:00.000Z`;
      const recibido =
        hito === "hito_despacho"
          ? despacho
          : `${mes}-${dia}T11:${String(idx).padStart(2, "0")}:20.000Z`;
      eventos.push({
        id: `e-${i}-${hito}`,
        agregado: "atencion",
        agregadoId: aId,
        tipo: hito,
        datos: { hito },
        origen: hito === "hito_despacho" ? "web" : "pwa",
        ocurridoEn: ocurrido,
        recibidoEn: recibido,
      });
    });

    eventos.push({
      id: `e-ent-${i}`,
      agregado: "atencion",
      agregadoId: aId,
      tipo: "entrega",
      datos: { receptorNombre: "Receptor Sintético" },
      origen: "pwa",
      ocurridoEn: `${mes}-${dia}T11:20:00.000Z`,
      recibidoEn: `${mes}-${dia}T11:20:15.000Z`,
    });
    eventos.push({
      id: `e-cie-${i}`,
      agregado: "atencion",
      agregadoId: aId,
      tipo: "cerrar_atencion",
      datos: null,
      origen: "pwa",
      ocurridoEn: `${mes}-${dia}T11:30:00.000Z`,
      recibidoEn: `${mes}-${dia}T11:30:10.000Z`,
    });
  }

  for (let i = 1; i <= 3; i++) {
    eventos.push({
      id: `e-rec-${i}`,
      agregado: "solicitud_traslado",
      agregadoId: `00000000-0000-4000-8000-00000000010${i}`,
      tipo: "rechazar",
      datos: { motivo_rechazo_id: 1 },
      origen: "web",
      ocurridoEn: `2026-11-0${i}T09:00:00.000Z`,
      recibidoEn: `2026-11-0${i}T09:00:00.000Z`,
    });
  }
  for (let i = 1; i <= 2; i++) {
    eventos.push({
      id: `e-sus-${i}`,
      agregado: "solicitud_traslado",
      agregadoId: `00000000-0000-4000-8000-00000000010${i + 3}`,
      tipo: "suspender",
      datos: { motivo_suspension_id: 2 },
      origen: "web",
      ocurridoEn: `2026-11-0${i + 3}T09:00:00.000Z`,
      recibidoEn: `2026-11-0${i + 3}T09:00:00.000Z`,
    });
  }

  return {
    claves: [
      { id: 4, codigo: "4", descripcion: "Clave 4" },
      { id: 6, codigo: "6", descripcion: "Clave 6" },
    ],
    solicitudes,
    atenciones,
    eventos,
    exportaciones: [
      { hasta: "2026-10-27", generadoEn: "2026-10-28T15:00:00.000Z" },
      { hasta: "2026-10-28", generadoEn: "2026-10-29T15:00:00.000Z" },
      { hasta: "2026-10-29", generadoEn: "2026-10-30T15:00:00.000Z" },
      { hasta: "2026-10-30", generadoEn: "2026-11-02T14:00:00.000Z" },
      { hasta: "2026-10-31", generadoEn: "2026-11-02T15:00:00.000Z" },
    ],
  };
}

describe("kpi/indicadores (KIN-026)", () => {
  it("devuelve exactamente los 12 KPI del Apéndice A.3 en orden", () => {
    const resultado = calcularKpis(construirFixtureBase(), {});
    expect(resultado.kpis.map((k) => k.codigo)).toEqual([
      "KPI-P1",
      "KPI-P2",
      "KPI-P3",
      "KPI-P4",
      "KPI-P5",
      "KPI-P6",
      "KPI-S1",
      "KPI-S2",
      "KPI-S3",
      "KPI-S4",
      "KPI-S5",
      "KPI-S6",
    ]);
  });

  it("evalúa KPI-P1, KPI-P4, KPI-P5 y KPI-P6 e informa KPI-S4 sin veredicto", () => {
    const resultado = calcularKpis(construirFixtureBase(), {});
    const porCodigo = new Map(resultado.kpis.map((k) => [k.codigo, k]));

    expect(porCodigo.get("KPI-P1")).toMatchObject({
      estado: "medido",
      valorTexto: "100,0 %",
      cumpleMeta: true,
      muestra: 10,
    });
    expect(porCodigo.get("KPI-P4")).toMatchObject({
      estado: "medido",
      valorTexto: "100,0 %",
      cumpleMeta: true,
      muestra: 5,
    });
    expect(porCodigo.get("KPI-P5")).toMatchObject({
      estado: "medido",
      cumpleMeta: true,
      muestra: 10,
    });
    expect(porCodigo.get("KPI-P6")).toMatchObject({
      estado: "medido",
      valorTexto: "1 día hábil",
      cumpleMeta: true,
      muestra: 5,
    });
    expect(porCodigo.get("KPI-S4")).toMatchObject({
      estado: "informativo",
      valorTexto: "p95 20,0 s · 0 dup.",
      cumpleMeta: null,
    });
    expect(porCodigo.get("KPI-S4")?.detalle).toContain("0 duplicados, p95 20 s");
    expect(porCodigo.get("KPI-S5")).toMatchObject({
      estado: "fuente_externa",
      cumpleMeta: null,
    });
  });

  it("aplica supresión RNF-12 en desgloses por clave con menos de 5 casos", () => {
    const base = construirFixtureBase();
    base.solicitudes.push(
      { id: "00000000-0000-4000-8000-000000000191", claveId: 4, recibidaEn: "2026-11-05T10:00:00.000Z" },
      { id: "00000000-0000-4000-8000-000000000192", claveId: 4, recibidaEn: "2026-11-06T10:00:00.000Z" },
    );
    base.atenciones.push(
      { id: "00000000-0000-4000-8000-000000000291", solicitudId: "00000000-0000-4000-8000-000000000191" },
      { id: "00000000-0000-4000-8000-000000000292", solicitudId: "00000000-0000-4000-8000-000000000192" },
    );
    base.eventos.push(
      {
        id: "e-c4-1",
        agregado: "atencion",
        agregadoId: "00000000-0000-4000-8000-000000000291",
        tipo: "hito_despacho",
        datos: null,
        origen: "web",
        ocurridoEn: "2026-11-05T10:15:00.000Z",
        recibidoEn: "2026-11-05T10:15:00.000Z",
      },
      {
        id: "e-c4-2",
        agregado: "atencion",
        agregadoId: "00000000-0000-4000-8000-000000000292",
        tipo: "hito_despacho",
        datos: null,
        origen: "web",
        ocurridoEn: "2026-11-06T10:25:00.000Z",
        recibidoEn: "2026-11-06T10:25:00.000Z",
      },
    );

    const resultado = calcularKpis(base, {});
    const filaClave4 = resultado.desgloseDespachoPorClave.find((f) => f.claveId === 4);
    const filaClave6 = resultado.desgloseDespachoPorClave.find((f) => f.claveId === 6);

    expect(filaClave4).toMatchObject({ estado: "suprimido_rnf12", conteo: null, p50Min: null, p90Min: null });
    expect(filaClave6).toMatchObject({ estado: "visible", conteo: 10 });
  });

  it("maneja estado sin_datos y suprimido_rnf12 en KPI-P1 cuando la muestra es vacía o baja", () => {
    const vacio = calcularKpis(
      { claves: [], solicitudes: [], atenciones: [], eventos: [], exportaciones: [] },
      {},
    );
    const porCodigoVacio = new Map(vacio.kpis.map((k) => [k.codigo, k]));
    expect(porCodigoVacio.get("KPI-P1")?.estado).toBe("sin_datos");
    expect(porCodigoVacio.get("KPI-P4")?.estado).toBe("sin_datos");
    expect(porCodigoVacio.get("KPI-P5")?.estado).toBe("sin_datos");
    expect(porCodigoVacio.get("KPI-P6")?.estado).toBe("sin_datos");

    const muestraBaja = construirFixtureBase();
    muestraBaja.eventos = muestraBaja.eventos.filter(
      (e) => e.tipo !== "cerrar_atencion" || e.agregadoId.endsWith("201"),
    );
    const resBaja = calcularKpis(muestraBaja, {});
    expect(resBaja.kpis.find((k) => k.codigo === "KPI-P1")?.estado).toBe("suprimido_rnf12");
  });

  it("aplica supresión RNF-12 en KPI-P4, KPI-P6 y KPI-S4 cuando n < 5", () => {
    const base = construirFixtureBase();
    base.eventos = base.eventos
      .filter((e) => e.tipo !== "rechazar" && e.tipo !== "suspender" && e.origen !== "pwa")
      .concat([
        {
          id: "e-p4-1",
          agregado: "solicitud_traslado",
          agregadoId: base.solicitudes[0]!.id,
          tipo: "rechazar",
          datos: { motivo_rechazo_id: 1 },
          origen: "web",
          ocurridoEn: "2026-11-01T10:00:00.000Z",
          recibidoEn: "2026-11-01T10:00:00.000Z",
        },
        {
          id: "e-s4-1",
          agregado: "atencion",
          agregadoId: base.atenciones[0]!.id,
          tipo: "hito_salida",
          datos: { hito: "salida" },
          origen: "pwa",
          ocurridoEn: "2026-11-01T10:00:00.000Z",
          recibidoEn: "2026-11-01T10:00:05.000Z",
        },
      ]);
    base.exportaciones = [{ hasta: "2026-10-31", generadoEn: "2026-11-02T14:00:00.000Z" }];

    const porCodigo = new Map(calcularKpis(base, {}).kpis.map((k) => [k.codigo, k]));
    for (const codigo of ["KPI-P4", "KPI-P6", "KPI-S4"] as const) {
      expect(porCodigo.get(codigo)).toMatchObject({
        estado: "suprimido_rnf12",
        valorTexto: "Oculto por privacidad",
        muestra: null,
        cumpleMeta: null,
      });
    }
  });

  it("KPI-S4 sin muestra PWA queda informativo y sin veredicto", () => {
    const base = construirFixtureBase();
    base.eventos = base.eventos.filter((e) => e.origen !== "pwa");
    const s4 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-S4");

    expect(s4).toMatchObject({ estado: "informativo", valorTexto: "Sin datos", muestra: 0, cumpleMeta: null });
  });

  it.each([
    { segundos: 60, detalle: "0 duplicados, p95 60 s" },
    { segundos: 60.001, detalle: "0 duplicados, p95 60,001 s" },
    { segundos: 600, detalle: "0 duplicados, p95 600 s" },
  ])("KPI-S4 informa p95 de $segundos s sin compararlo con la meta", ({ segundos, detalle }) => {
    const ocurridoEn = "2026-11-02T12:00:00.000Z";
    const recibidoEn = new Date(Date.parse(ocurridoEn) + segundos * 1000).toISOString();
    const eventos = Array.from({ length: 5 }, (_, i): EventoKpi => ({
      id: `e-${i}`,
      agregado: "atencion",
      agregadoId: `a-${i}`,
      tipo: "hito_salida",
      datos: null,
      origen: "pwa",
      ocurridoEn,
      recibidoEn,
    }));
    const base = { claves: [], solicitudes: [], atenciones: [], eventos, exportaciones: [] };
    const s4 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-S4");

    expect(s4).toMatchObject({ estado: "informativo", muestra: 5, cumpleMeta: null });
    expect(s4?.detalle).toContain(detalle);
    expect(s4?.detalle).toContain("captura-a-servidor");
    expect(s4?.detalle).toContain("el sistema no registra un evento de reconexión");
    expect(s4?.detalle).not.toContain("p95 supera 60 s");
  });

  it("KPI-S4 queda informativo e indica descartes si todas las latencias son negativas", () => {
    const base = construirFixtureBase();
    base.eventos = base.eventos.filter((e) => e.origen !== "pwa");
    for (let i = 0; i < 5; i++) {
      base.eventos.push({
        id: `e-skew-${i}`,
        agregado: "atencion",
        agregadoId: base.atenciones[i]!.id,
        tipo: "hito_salida",
        datos: { hito: "salida" },
        origen: "pwa",
        ocurridoEn: "2026-11-02T12:00:00.000Z",
        recibidoEn: "2026-11-02T11:55:00.000Z",
      });
    }

    const s4 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-S4");
    expect(s4).toMatchObject({ estado: "informativo", muestra: null, cumpleMeta: null });
    expect(s4?.detalle).toContain("5");
    expect(s4?.detalle).toContain("reloj");
  });

  it("KPI-P6 respeta filtros desde y hasta sobre exportacion_estadistica", () => {
    const base = construirFixtureBase();
    const res = calcularKpis(base, { desde: "2026-12-01", hasta: "2026-12-31" });
    expect(res.kpis.find((k) => k.codigo === "KPI-P6")?.estado).toBe("sin_datos");
  });

  it("KPI-P1 evalúa la meta sobre el porcentaje redondeado a 1 decimal", () => {
    const base = construirFixtureBase();
    // 1899/2000 = 94,95 -> 95,0 % en pantalla.
    const solicitudes = Array.from({ length: 2000 }, (_, i) => ({
      id: `s-${i}`,
      claveId: 6,
      recibidaEn: "2026-10-10T10:00:00.000Z",
    }));
    const atenciones = solicitudes.map((s, i) => ({ id: `a-${i}`, solicitudId: s.id }));
    const eventos: EventoKpi[] = [];
    const plantillaHitos = base.eventos.filter(
      (e) =>
        e.agregadoId === base.atenciones[0]!.id &&
        (e.tipo.startsWith("hito_") || e.tipo === "entrega"),
    );
    for (let i = 0; i < 2000; i++) {
      const aId = `a-${i}`;
      eventos.push({
        id: `c-${i}`,
        agregado: "atencion",
        agregadoId: aId,
        tipo: "cerrar_atencion",
        datos: null,
        origen: "pwa",
        ocurridoEn: "2026-10-10T12:00:00.000Z",
        recibidoEn: "2026-10-10T12:00:05.000Z",
      });
      if (i < 1899) {
        plantillaHitos.forEach((plantilla, idx) => {
          eventos.push({ ...plantilla, id: `h-${i}-${idx}`, agregadoId: aId });
        });
      }
    }
    const p1 = calcularKpis(
      { claves: base.claves, solicitudes, atenciones, eventos, exportaciones: [] },
      {},
    ).kpis.find((k) => k.codigo === "KPI-P1");
    expect(p1).toMatchObject({ valorTexto: "95,0 %", cumpleMeta: true });
  });

  it("KPI-P5 omite muestra total en el detalle cuando hay celdas suprimidas en el desglose", () => {
    const base = construirFixtureBase();
    base.solicitudes.push(
      { id: "00000000-0000-4000-8000-000000000191", claveId: 4, recibidaEn: "2026-11-05T10:00:00.000Z" },
      { id: "00000000-0000-4000-8000-000000000192", claveId: 4, recibidaEn: "2026-11-06T10:00:00.000Z" },
    );
    base.atenciones.push(
      { id: "00000000-0000-4000-8000-000000000291", solicitudId: "00000000-0000-4000-8000-000000000191" },
      { id: "00000000-0000-4000-8000-000000000292", solicitudId: "00000000-0000-4000-8000-000000000192" },
    );
    base.eventos.push(
      {
        id: "e-c4-1",
        agregado: "atencion",
        agregadoId: "00000000-0000-4000-8000-000000000291",
        tipo: "hito_despacho",
        datos: null,
        origen: "web",
        ocurridoEn: "2026-11-05T10:15:00.000Z",
        recibidoEn: "2026-11-05T10:15:00.000Z",
      },
      {
        id: "e-c4-2",
        agregado: "atencion",
        agregadoId: "00000000-0000-4000-8000-000000000292",
        tipo: "hito_despacho",
        datos: null,
        origen: "web",
        ocurridoEn: "2026-11-06T10:25:00.000Z",
        recibidoEn: "2026-11-06T10:25:00.000Z",
      },
    );

    const p5 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-P5");
    expect(p5?.estado).toBe("medido");
    expect(p5?.muestra).toBeNull();
    expect(p5?.detalle).not.toContain("12 despachos");
    expect(p5?.detalle).toContain("privacidad");
    expect(p5?.tendenciaSuprimida).toBe(true);
    expect(p5?.metricasTendencia).toEqual([]);
  });

  it("KPI-P5 exige >= 5 muestras en mes base y mes actual para decidir cumplimiento", () => {
    const base = construirFixtureBase();
    // Deja solo 2 despachos en 2026-10 y 5 en 2026-11.
    const octIds = new Set(base.atenciones.slice(0, 3).map((a) => a.id));
    base.eventos = base.eventos.filter((e) => !(e.tipo === "hito_despacho" && octIds.has(e.agregadoId)));

    const p5 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-P5");
    expect(p5).toMatchObject({ estado: "medido", cumpleMeta: null });
    expect(p5?.detalle).toContain("Línea base mensual insuficiente");
    expect(p5?.detalle).not.toContain("2026-10 P90");
  });

  it("KPI-P5 agrupa meses en Chile y toma el primer hito_despacho cronológico aunque llegue desordenado", () => {
    const base = construirFixtureBase();
    // Solicitud a las 22:30 CLST del 31-oct (2026-11-01T01:30:00Z) debe caer en 2026-10.
    base.solicitudes[0]!.recibidaEn = "2026-11-01T01:30:00.000Z";
    const despacho0 = base.eventos.find(
      (e) => e.agregadoId === base.atenciones[0]!.id && e.tipo === "hito_despacho",
    )!;
    despacho0.ocurridoEn = "2026-11-01T01:50:00.000Z";
    base.eventos.unshift({
      ...despacho0,
      id: "e-tardio-desordenado",
      ocurridoEn: "2026-11-01T03:00:00.000Z",
    });

    const p5 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-P5");
    expect(p5?.cumpleMeta).toBe(true);
    expect(p5?.detalle).toContain("Base 2026-10");
  });

  it("filtra KPI-P1, KPI-P4, KPI-P5 y KPI-S4 por claveId cuando se especifica", () => {
    const base = construirFixtureBase();
    const resClave4 = calcularKpis(base, { claveId: 4 });
    const porCodigo = new Map(resClave4.kpis.map((k) => [k.codigo, k]));
    expect(porCodigo.get("KPI-P1")?.estado).toBe("sin_datos");
    expect(porCodigo.get("KPI-P4")?.estado).toBe("sin_datos");
    expect(porCodigo.get("KPI-P5")?.estado).toBe("sin_datos");
    expect(porCodigo.get("KPI-S4")).toMatchObject({ estado: "informativo", cumpleMeta: null });
  });

  it("claveId aísla P1, P4, P5 y S4 a las solicitudes de esa clave cuando hay datos en ambas", () => {
    const base = construirFixtureBase();
    base.solicitudes.forEach((s, i) => {
      s.claveId = i < 5 ? 6 : 4;
    });

    const sinFiltro = new Map(calcularKpis(base, {}).kpis.map((k) => [k.codigo, k]));
    const clave6 = new Map(calcularKpis(base, { claveId: 6 }).kpis.map((k) => [k.codigo, k]));
    const clave4 = new Map(calcularKpis(base, { claveId: 4 }).kpis.map((k) => [k.codigo, k]));

    expect(sinFiltro.get("KPI-P1")?.muestra).toBe(10);
    expect(clave6.get("KPI-P1")).toMatchObject({ estado: "medido", muestra: 5 });
    expect(clave4.get("KPI-P1")).toMatchObject({ estado: "medido", muestra: 5 });

    // Los rechazos y suspensiones de la fixture apuntan solo a solicitudes de la clave 6.
    expect(sinFiltro.get("KPI-P4")?.muestra).toBe(5);
    expect(clave6.get("KPI-P4")).toMatchObject({ estado: "medido", muestra: 5 });
    expect(clave4.get("KPI-P4")?.estado).toBe("sin_datos");

    expect(clave6.get("KPI-P5")).toMatchObject({ estado: "medido", muestra: 5 });
    expect(clave4.get("KPI-P5")).toMatchObject({ estado: "medido", muestra: 5 });
    expect(sinFiltro.get("KPI-S4")?.detalle).toContain("100 eventos PWA");
    expect(clave6.get("KPI-S4")?.detalle).toContain("50 eventos PWA");
    expect(clave4.get("KPI-S4")?.detalle).toContain("50 eventos PWA");
  });

  it("KPI-P1 reconoce entrega_paciente sin evento entrega y excluye cierres por suspensión", () => {
    const base = construirFixtureBase();
    // Emula la semilla: cierra en solicitud_traslado + entrega_paciente sin evento `entrega`.
    base.eventos = base.eventos.filter((e) => e.tipo !== "entrega" && e.tipo !== "cerrar_atencion");
    const entregasAtencionIds: string[] = [];
    for (let i = 0; i < 6; i++) {
      const sId = base.solicitudes[i]!.id;
      const aId = base.atenciones[i]!.id;
      entregasAtencionIds.push(aId);
      base.eventos.push({
        id: `e-seed-cerrar-${i}`,
        agregado: "solicitud_traslado",
        agregadoId: sId,
        tipo: "cerrar",
        datos: { completa: true },
        origen: "web",
        ocurridoEn: "2026-10-10T12:00:00.000Z",
        recibidoEn: "2026-10-10T12:00:00.000Z",
      });
    }
    // Atención cerrada por rama suspendida (D-93/D-106): no debe penalizar KPI-P1.
    base.eventos.push({
      id: "e-susp-cierre",
      agregado: "atencion",
      agregadoId: base.atenciones[7]!.id,
      tipo: "cerrar_atencion",
      datos: { ruta: "suspension" },
      origen: "pwa",
      ocurridoEn: "2026-11-05T12:00:00.000Z",
      recibidoEn: "2026-11-05T12:00:05.000Z",
    });

    const p1 = calcularKpis({ ...base, entregasAtencionIds }, {}).kpis.find((k) => k.codigo === "KPI-P1");
    expect(p1).toMatchObject({ estado: "medido", valorTexto: "100,0 %", muestra: 6, cumpleMeta: true });
  });

  it("KPI-S4 suprime si latencias válidas < 5 y oculta conteo de descartes < 5", () => {
    const base = construirFixtureBase();
    base.eventos = base.eventos.filter((e) => e.origen !== "pwa");
    for (let i = 0; i < 5; i++) {
      base.eventos.push({
        id: `e-mix-${i}`,
        agregado: "atencion",
        agregadoId: base.atenciones[i]!.id,
        tipo: "hito_salida",
        datos: { hito: "salida" },
        origen: "pwa",
        ocurridoEn: "2026-11-02T12:00:00.000Z",
        recibidoEn: i < 2 ? "2026-11-02T12:00:10.000Z" : "2026-11-02T11:55:00.000Z",
      });
    }
    const s4Sup = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-S4");
    expect(s4Sup).toMatchObject({ estado: "suprimido_rnf12", muestra: null, cumpleMeta: null });

    for (let i = 5; i < 8; i++) {
      base.eventos.push({
        id: `e-ok-${i}`,
        agregado: "atencion",
        agregadoId: base.atenciones[i]!.id,
        tipo: "hito_salida",
        datos: { hito: "salida" },
        origen: "pwa",
        ocurridoEn: "2026-11-02T12:00:00.000Z",
        recibidoEn: "2026-11-02T12:00:10.000Z",
      });
    }
    const s4 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-S4");
    expect(s4).toMatchObject({ estado: "informativo", cumpleMeta: null });
    expect(s4?.detalle).toContain("captura-a-servidor");
    expect(s4?.detalle).toContain("con descartes por reloj adelantado");
    expect(s4?.detalle).not.toContain("3 descartadas");
  });

  describe("RNF-12 en conteos auxiliares", () => {
    function sinHitoSalida(base: ReturnType<typeof construirFixtureBase>, indices: number[]) {
      const ids = new Set(indices.map((i) => base.atenciones[i]!.id));
      base.eventos = base.eventos.filter((e) => !(e.tipo === "hito_salida" && ids.has(e.agregadoId)));
    }

    it("KPI-P1 muestra 'X de N' cuando numerador y complemento son 0 o >= 5", () => {
      const p1 = calcularKpis(construirFixtureBase(), {}).kpis.find((k) => k.codigo === "KPI-P1");
      expect(p1?.detalle).toContain("10 de 10");

      const mitad = construirFixtureBase();
      sinHitoSalida(mitad, [5, 6, 7, 8, 9]);
      const p1Mitad = calcularKpis(mitad, {}).kpis.find((k) => k.codigo === "KPI-P1");
      expect(p1Mitad).toMatchObject({ estado: "medido", valorTexto: "50,0 %" });
      expect(p1Mitad?.detalle).toContain("5 de 10");
    });

    it("KPI-P1 omite 'X de N' cuando el complemento está entre 1 y 4", () => {
      const base = construirFixtureBase();
      sinHitoSalida(base, [7, 8, 9]);
      const p1 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-P1");
      expect(p1).toMatchObject({ estado: "medido", muestra: 10, desgloseParSuprimido: true });
      expect(p1?.detalle).toMatch(/^10 atenciones cerradas/);
      expect(p1?.detalle).not.toMatch(/\d+ de 10/);
    });

    it("KPI-P1 omite 'X de N' cuando el numerador está entre 1 y 4", () => {
      const base = construirFixtureBase();
      sinHitoSalida(base, [2, 3, 4, 5, 6, 7, 8, 9]);
      const p1 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-P1");
      expect(p1?.detalle).toMatch(/^10 atenciones cerradas/);
      expect(p1?.detalle).not.toMatch(/\d+ de 10/);
    });

    function agregarExcepciones(
      base: ReturnType<typeof construirFixtureBase>,
      { conMotivo, sinMotivo }: { conMotivo: number; sinMotivo: number },
    ) {
      base.eventos = base.eventos.filter((e) => e.tipo !== "rechazar" && e.tipo !== "suspender");
      const crear = (n: number, datos: Record<string, unknown>, prefijo: string) => {
        for (let i = 0; i < n; i++) {
          base.eventos.push({
            id: `e-${prefijo}-${i}`,
            agregado: "solicitud_traslado",
            agregadoId: base.solicitudes[i % base.solicitudes.length]!.id,
            tipo: "rechazar",
            datos,
            origen: "web",
            ocurridoEn: "2026-11-01T09:00:00.000Z",
            recibidoEn: "2026-11-01T09:00:00.000Z",
          });
        }
      };
      crear(conMotivo, { motivo_rechazo_id: 1 }, "cm");
      crear(sinMotivo, {}, "sm");
    }

    it("KPI-P4 muestra 'X de N' cuando el par es publicable y lo omite si el complemento es 1-4", () => {
      const visible = construirFixtureBase();
      agregarExcepciones(visible, { conMotivo: 5, sinMotivo: 5 });
      const p4Visible = calcularKpis(visible, {}).kpis.find((k) => k.codigo === "KPI-P4");
      expect(p4Visible).toMatchObject({ estado: "medido", valorTexto: "50,0 %" });
      expect(p4Visible?.detalle).toContain("5 de 10");

      const complemento = construirFixtureBase();
      agregarExcepciones(complemento, { conMotivo: 6, sinMotivo: 3 });
      const p4 = calcularKpis(complemento, {}).kpis.find((k) => k.codigo === "KPI-P4");
      expect(p4).toMatchObject({ estado: "medido", muestra: 9, cumpleMeta: false, desgloseParSuprimido: true });
      expect(p4?.detalle).toMatch(/^9 rechazos o suspensiones/);
      expect(p4?.detalle).not.toMatch(/\d+ de 9/);
    });

    it("KPI-P4 omite 'X de N' cuando el numerador está entre 1 y 4", () => {
      const base = construirFixtureBase();
      agregarExcepciones(base, { conMotivo: 2, sinMotivo: 6 });
      const p4 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-P4");
      expect(p4?.detalle).toMatch(/^8 rechazos o suspensiones/);
      expect(p4?.detalle).not.toMatch(/\d+ de 8/);
    });

    function duplicarHitosPwa(base: ReturnType<typeof construirFixtureBase>, cantidad: number) {
      for (let i = 0; i < cantidad; i++) {
        base.eventos.push({
          id: `e-dup-${i}`,
          agregado: "atencion",
          agregadoId: base.atenciones[i]!.id,
          tipo: "hito_salida",
          datos: { hito: "hito_salida" },
          origen: "pwa",
          ocurridoEn: "2026-11-02T12:00:00.000Z",
          recibidoEn: "2026-11-02T12:00:10.000Z",
        });
      }
    }

    it("KPI-S4 informa duplicados sin veredicto ni conteos exactos entre 1 y 4", () => {
      for (const cantidad of [1, 4]) {
        const base = construirFixtureBase();
        duplicarHitosPwa(base, cantidad);
        const s4 = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-S4");
        expect(s4).toMatchObject({ estado: "informativo", valorTexto: "p95 20,0 s · < 5 dup.", cumpleMeta: null });
        expect(s4?.detalle).toContain("< 5 duplicados, p95 20 s");
        expect(s4?.detalle).not.toMatch(/\b[1-4] duplicados?/);
      }
    });

    it("KPI-S4 muestra el número exacto de duplicados cuando es 0 o >= 5", () => {
      const sin = calcularKpis(construirFixtureBase(), {}).kpis.find((k) => k.codigo === "KPI-S4");
      expect(sin?.valorTexto).toContain("0 dup.");

      const base = construirFixtureBase();
      duplicarHitosPwa(base, 5);
      const con = calcularKpis(base, {}).kpis.find((k) => k.codigo === "KPI-S4");
      expect(con?.valorTexto).toContain("5 dup.");
      expect(con?.detalle).toContain("5 duplicados, p95 20 s");
    });
  });
});
