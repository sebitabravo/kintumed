import { describe, expect, it } from "vitest";
import {
  agregarConteosPorMes,
  contenidoSinCodigoPaciente,
  diasHabilesDesdeCierrePeriodo,
  hashContenido,
  serializarCsv,
  validarRangoExportacion,
} from "./agregar.js";
import {
  COLUMNAS_EXCLUIDAS_DIGITACION,
  ENCABEZADOS_CSV_EXPORTACION,
  ENCABEZADOS_HOJA_EXPORTACION,
  nombreHojaMes,
} from "./especificacion.js";
import { leerEncabezadosDesdeXlsx, serializarXlsx } from "./xlsx.js";

const ORIGEN = [
  {
    recibidaEn: "2026-11-03T15:00:00.000Z",
    claveId: 6,
    recintoNombre: "DOMICILIO TEMUCO",
    tipoMovilNombre: "BASICO",
    baseCodigo: "13",
  },
  {
    recibidaEn: "2026-11-03T18:00:00.000Z",
    claveId: 6,
    recintoNombre: "DOMICILIO TEMUCO",
    tipoMovilNombre: "BASICO",
    baseCodigo: "13",
  },
  {
    recibidaEn: "2026-11-10T12:00:00.000Z",
    claveId: 4,
    recintoNombre: "H. PLC",
    tipoMovilNombre: null,
    baseCodigo: null,
  },
] as const;

describe("especificacion exportacion (KIN-027)", () => {
  it("conserva encabezados no identificables y excluye columnas del Excel", () => {
    const texto = ENCABEZADOS_HOJA_EXPORTACION.join("|");
    for (const excluida of COLUMNAS_EXCLUIDAS_DIGITACION) {
      expect(texto).not.toContain(excluida);
    }
    expect(ENCABEZADOS_HOJA_EXPORTACION).toEqual([
      "FECHA",
      "HORA RECEPCION SOLICITUD",
      "CLAVE DE SOLICITUD",
      "SERVICIO CLÍNICO DE ORIGEN",
      "DESTINO SOLICITADO (SERVICIO /UNIDAD)",
      "NRO. FAT",
      "HORA ACTIVACION  MÓVIL",
      "HORA QUE SE EJECUTA EL TRASLADO",
      "Nº DE MOVIL QUE EJECUTA TRASLADO",
      "TIPO MOVIL",
      "BASE QUE EJECUTA TRASLADO",
      "HORA RECEPCION PACIENTE DESTINO",
      "CANTIDAD",
    ]);
    expect(nombreHojaMes(2026, 11)).toBe("NOVIEMBRE 2026");
  });
});

describe("agregarConteosPorMes", () => {
  it("agrupa por mes, clave, tipo, base y recinto", () => {
    const hojas = agregarConteosPorMes(ORIGEN, "2026-11-01", "2026-11-30");
    expect(hojas).toHaveLength(1);
    expect(hojas[0].nombre).toBe("NOVIEMBRE 2026");
    expect(hojas[0].filas).toHaveLength(2);
    const claveSeis = hojas[0].filas.find((f) => f["CLAVE DE SOLICITUD"] === "6");
    const claveCuatro = hojas[0].filas.find((f) => f["CLAVE DE SOLICITUD"] === "4");
    expect(claveSeis?.["CANTIDAD"]).toBe("2");
    expect(claveCuatro?.["CANTIDAD"]).toBe("1");
    expect(claveCuatro?.["TIPO MOVIL"]).toBe("");
  });

  it("incluye hoja vacía para mes sin solicitudes", () => {
    const hojas = agregarConteosPorMes(ORIGEN, "2026-10-01", "2026-11-30");
    expect(hojas.map((h) => h.nombre)).toEqual(["OCTUBRE 2026", "NOVIEMBRE 2026"]);
    expect(hojas[0].filas).toHaveLength(0);
  });
});

describe("serializarCsv", () => {
  it("usa encabezados CSV con MES y no incluye códigos PAC", () => {
    const hojas = agregarConteosPorMes(ORIGEN, "2026-11-01", "2026-11-30");
    const csv = serializarCsv(hojas);
    const primera = csv.replace(/^\uFEFF/, "").split("\n")[0];
    expect(primera.split(",")).toEqual([...ENCABEZADOS_CSV_EXPORTACION]);
    expect(contenidoSinCodigoPaciente(csv)).toBe(true);
    expect(hashContenido(csv)).toHaveLength(64);
    expect(hashContenido(csv)).toBe(hashContenido(csv));
  });
});

describe("serializarXlsx", () => {
  it("genera hojas con encabezados que coinciden con la especificación", () => {
    const hojas = agregarConteosPorMes(ORIGEN, "2026-11-01", "2026-11-30");
    const bytes = serializarXlsx(hojas);
    const encabezados = leerEncabezadosDesdeXlsx(bytes);
    expect(encabezados[0]).toEqual([...ENCABEZADOS_HOJA_EXPORTACION]);
    const xml = Buffer.from(bytes).toString("utf8");
    expect(contenidoSinCodigoPaciente(xml)).toBe(true);
  });
});

describe("validarRangoExportacion", () => {
  it("rechaza rango invertido", () => {
    expect(validarRangoExportacion("2026-11-10", "2026-11-01")).toEqual({
      ok: false,
      campos: [{ campo: "hasta", mensaje: "rango_invertido" }],
    });
  });
});

describe("diasHabilesDesdeCierrePeriodo", () => {
  it("cuenta solo días hábiles desde el día siguiente al cierre y excluye feriados chilenos", () => {
    const hasta = "2026-11-30";
    const viernes = new Date("2026-12-04T12:00:00.000Z");
    expect(diasHabilesDesdeCierrePeriodo(hasta, viernes)).toBe(4);
    // 2027-01-01 es feriado (Año Nuevo) y 2027-01-02/03 son fin de semana: solo lunes 2027-01-04 es hábil.
    expect(diasHabilesDesdeCierrePeriodo("2026-12-31", new Date("2027-01-04T12:00:00.000Z"))).toBe(1);
  });
});