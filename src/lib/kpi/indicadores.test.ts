import { describe, expect, it } from "vitest";
import { calcularKpis, type DatosKpiEntrada } from "./indicadores";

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

function construirFixtureBase(): DatosKpiEntrada {
  const solicitudes: DatosKpiEntrada["solicitudes"] = [];
  const atenciones: DatosKpiEntrada["atenciones"] = [];
  const eventos: DatosKpiEntrada["eventos"] = [];

  for (let i = 1; i <= 6; i++) {
    const sId = `00000000-0000-4000-8000-00000000010${i}`;
    const aId = `00000000-0000-4000-8000-00000000020${i}`;
    const mes = i <= 3 ? "2026-10" : "2026-11";
    const dia = `0${i}`;
    const recibida = `${mes}-${dia}T10:00:00.000Z`;
    const despachoMin = i <= 3 ? 20 : 10;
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

  eventos.push(
    {
      id: "e-rec-1",
      agregado: "solicitud_traslado",
      agregadoId: "00000000-0000-4000-8000-000000000901",
      tipo: "rechazar",
      datos: { motivo_rechazo_id: 1 },
      origen: "web",
      ocurridoEn: "2026-11-01T09:00:00.000Z",
      recibidoEn: "2026-11-01T09:00:00.000Z",
    },
    {
      id: "e-sus-1",
      agregado: "solicitud_traslado",
      agregadoId: "00000000-0000-4000-8000-000000000902",
      tipo: "suspender",
      datos: { motivo_suspension_id: 2 },
      origen: "web",
      ocurridoEn: "2026-11-02T09:00:00.000Z",
      recibidoEn: "2026-11-02T09:00:00.000Z",
    },
  );

  return {
    claves: [
      { id: 4, codigo: "4", descripcion: "Clave 4" },
      { id: 6, codigo: "6", descripcion: "Clave 6" },
    ],
    solicitudes,
    atenciones,
    eventos,
    exportaciones: [{ hasta: "2026-10-31", generadoEn: "2026-11-02T12:00:00.000Z" }],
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

  it("calcula KPI-P1, KPI-P4, KPI-P5, KPI-P6 y KPI-S4 con sus metas exactas", () => {
    const resultado = calcularKpis(construirFixtureBase(), {});
    const porCodigo = new Map(resultado.kpis.map((k) => [k.codigo, k]));

    expect(porCodigo.get("KPI-P1")).toMatchObject({
      estado: "medido",
      valorTexto: "100,0 %",
      cumpleMeta: true,
      muestra: 6,
    });
    expect(porCodigo.get("KPI-P4")).toMatchObject({
      estado: "medido",
      valorTexto: "100,0 %",
      cumpleMeta: true,
      muestra: 2,
    });
    expect(porCodigo.get("KPI-P5")).toMatchObject({
      estado: "medido",
      cumpleMeta: true,
      muestra: 6,
    });
    expect(porCodigo.get("KPI-P6")).toMatchObject({
      estado: "medido",
      valorTexto: "1 día hábil",
      cumpleMeta: true,
      muestra: 1,
    });
    expect(porCodigo.get("KPI-S4")).toMatchObject({
      estado: "medido",
      cumpleMeta: true,
    });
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
    expect(filaClave6).toMatchObject({ estado: "visible", conteo: 6 });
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
    expect(porCodigoVacio.get("KPI-S4")?.estado).toBe("sin_datos");

    const muestraBaja = construirFixtureBase();
    muestraBaja.eventos = muestraBaja.eventos.filter(
      (e) => e.tipo !== "cerrar_atencion" || e.agregadoId.endsWith("201"),
    );
    const resBaja = calcularKpis(muestraBaja, {});
    expect(resBaja.kpis.find((k) => k.codigo === "KPI-P1")?.estado).toBe("suprimido_rnf12");
  });
});
