import { describe, expect, it } from "vitest";
import { REQUEST_STATES, VEHICLE_TYPES } from "../../db/enums.ts";
import {
  ETIQUETA_PROPIETARIO,
  ESTADOS_TERMINALES,
  GRUPO_ESTADO,
  INTERVALO_RESPALDO_MS,
  MENSAJES_ERROR_BANDEJA,
  TAMANO_PAGINA,
  resumenCambios,
  tiempoTranscurrido,
  consultaSinPagina,
  estadosDePropietario,
  etiquetaPropietario,
  finDiaChile,
  inicioDiaChile,
  interpretarBusqueda,
  opcionesPropietario,
  paginasBandeja,
  propietarioActual,
  propietarioPorDefecto,
  proximaAccionBandeja,
  puedeVerBandeja,
  suspensionPorIncidenteAplica,
  textoAvisoSuspensionPorIncidente,
  suspensionPendienteVisible,
  textoSuspensionesPendientes,
  rangoBandeja,
  validarConsultaBandeja,
} from "./bandeja";

const filaBandeja = (
  opciones: Partial<{
    id: string;
    estado: "registrada" | "en_gestion_cama" | "programada";
    folio: number;
    suspensionPendiente: boolean;
  }> = {},
) => ({
  id: opciones.id ?? "solicitud-1",
  folio: opciones.folio ?? 1,
  suspensionPendiente: opciones.suspensionPendiente ?? false,
  pacienteCodigo: "PAC-0001",
  clave: "Clave sintética",
  destino: "Destino sintético",
  recibidaEn: "2026-10-23T12:00:00.000Z",
  estado: opciones.estado ?? "registrada",
  claveRequiereCama: false,
});

describe("puedeVerBandeja", () => {
  it("solo deja entrar a los roles de consola", () => {
    for (const rol of ["operadora", "gestor_cama", "jefatura", "admin", "auditor"] as const) {
      expect(puedeVerBandeja(rol)).toBe(true);
    }
    expect(puedeVerBandeja("tripulacion")).toBe(false);
  });
});

describe("propietarioActual", () => {
  it.each([
    ["registrada", "operadora"],
    ["en_gestion_cama", "gestor_cama"],
    ["programada", "operadora"],
    ["despachada", "tripulacion"],
    ["en_curso", "tripulacion"],
    ["entregada", "tripulacion"],
    ["suspendida", "operadora"],
    ["cerrada", null],
    ["rechazada", null],
  ] as const)("%s -> %s", (estado, esperado) => {
    expect(propietarioActual(estado)).toBe(esperado);
  });

  it("traduce el propietario y el terminal", () => {
    expect(ETIQUETA_PROPIETARIO).toEqual({
      operadora: "Operadora",
      gestor_cama: "Gestión de cama",
      tripulacion: "Tripulación",
    });
    expect(etiquetaPropietario(null)).toBe("Sin propietario");
    expect(etiquetaPropietario("gestor_cama")).toBe("Gestión de cama");
  });
});

describe("ESTADOS_TERMINALES", () => {
  it("centraliza solo cerrada y rechazada, no suspendida", () => {
    expect(ESTADOS_TERMINALES).toEqual(["cerrada", "rechazada"]);
    expect(ESTADOS_TERMINALES).not.toContain("suspendida");
  });
});

describe("textoSuspensionesPendientes", () => {
  it("redacta el aviso de la operadora en singular y plural", () => {
    expect(textoSuspensionesPendientes(1)).toBe("1 traslado en ruta con un incidente que impide continuar");
    expect(textoSuspensionesPendientes(3)).toBe("3 traslados en ruta con un incidente que impide continuar");
  });
});

describe("suspensión pendiente por incidente en la bandeja", () => {
  it("solo aplica a despachada y en_curso", () => {
    expect(suspensionPorIncidenteAplica("despachada")).toBe(true);
    expect(suspensionPorIncidenteAplica("en_curso")).toBe(true);
    expect(suspensionPorIncidenteAplica("entregada")).toBe(false);
    expect(suspensionPorIncidenteAplica("suspendida")).toBe(false);
  });

  it("reemplaza la próxima acción por suspender cuando hay suspensión pendiente", () => {
    expect(proximaAccionBandeja("en_curso", false, true)).toEqual({
      accion: "suspender",
      etiqueta: "Suspender: incidente impide continuar",
    });
  });

  it("conserva la próxima acción del estado sin suspensión pendiente", () => {
    expect(proximaAccionBandeja("en_curso", false, false)).toEqual({
      accion: "registrar_entrega",
      etiqueta: "Registrar entrega",
    });
    expect(proximaAccionBandeja("entregada", false, true)).toEqual({
      accion: "cerrar",
      etiqueta: "Cierre por la tripulación",
    });
  });

  it("redacta el aviso del detalle con el tipo de incidente y en formato de usted", () => {
    expect(textoAvisoSuspensionPorIncidente("Vía cortada")).toBe(
      "Un incidente en ruta impide continuar el traslado (Vía cortada). Si no puede continuar, suspenda el traslado.",
    );
  });
});

describe("proximaAccionBandeja", () => {
  it.each([
    ["registrada", false, "programar", "Programar traslado"],
    ["registrada", true, "evaluar", "Evaluar factibilidad"],
    ["en_gestion_cama", false, null, "Gestionar cama"],
    ["programada", false, "asignar_movil", "Asignar móvil"],
    ["despachada", false, "hito_salida", "Registrar salida"],
    ["en_curso", false, "registrar_entrega", "Registrar entrega"],
    ["entregada", false, "cerrar", "Cierre por la tripulación"],
    ["suspendida", false, "reprogramar", "Reprogramar traslado"],
  ] as const)("%s/%s -> %s", (estado, requiereCama, accion, etiqueta) => {
    expect(proximaAccionBandeja(estado, requiereCama)).toEqual({ accion, etiqueta });
  });

  it("no inventa una acción para los estados terminales", () => {
    expect(proximaAccionBandeja("cerrada", true)).toBeNull();
    expect(proximaAccionBandeja("rechazada", true)).toBeNull();
  });
});

describe("estados activos de la bandeja", () => {
  it("asigna propietario y próxima acción a cada estado no terminal", () => {
    for (const estado of REQUEST_STATES) {
      if (estado === "cerrada" || estado === "rechazada") continue;

      expect(propietarioActual(estado), `${estado} debe tener propietario`).not.toBeNull();
      expect(
        proximaAccionBandeja(estado, false),
        `${estado} debe tener próxima acción`,
      ).not.toBeNull();
    }
  });
});

describe("interpretarBusqueda", () => {
  it("acepta folio y código sintético, con espacios y minúsculas", () => {
    expect(interpretarBusqueda("")).toEqual({ tipo: "ninguna" });
    expect(interpretarBusqueda("   ")).toEqual({ tipo: "ninguna" });
    expect(interpretarBusqueda("6001")).toEqual({ tipo: "folio", folio: 6001 });
    expect(interpretarBusqueda(" 6001 ")).toEqual({ tipo: "folio", folio: 6001 });
    expect(interpretarBusqueda("PAC-0001")).toEqual({ tipo: "paciente", codigo: "PAC-0001" });
    expect(interpretarBusqueda("pac-0001")).toEqual({ tipo: "paciente", codigo: "PAC-0001" });
  });

  it("rechaza identidad, RUN y códigos fuera de formato", () => {
    expect(interpretarBusqueda("00.000.000-0")).toBeNull();
    expect(interpretarBusqueda("Paciente Sintético")).toBeNull();
    expect(interpretarBusqueda("PAC-")).toBeNull();
    expect(interpretarBusqueda("PAC-123456789")).toBeNull();
    expect(interpretarBusqueda("12345678901")).toBeNull();
    expect(interpretarBusqueda("2147483648")).toBeNull();
    expect(interpretarBusqueda("0")).toBeNull();
  });
});

const errorDe = (
  parametros: Record<string, string | undefined>,
  rol: "operadora" | "gestor_cama" | "jefatura" | "admin" | "auditor",
) => {
  const resultado = validarConsultaBandeja(parametros, rol);
  if (resultado.ok) throw new Error("se esperaba un error de validación");
  return resultado.errores;
};

describe("validarConsultaBandeja", () => {
  it("aplica el propietario por defecto según el rol", () => {
    expect(validarConsultaBandeja({}, "operadora")).toEqual({
      ok: true,
      filtros: { q: "", propietario: "operadora", pagina: 1 },
    });
    expect(validarConsultaBandeja({}, "gestor_cama")).toEqual({
      ok: true,
      filtros: { q: "", propietario: "gestor_cama", pagina: 1 },
    });
    expect(validarConsultaBandeja({}, "jefatura")).toEqual({
      ok: true,
      filtros: { q: "", propietario: "todas", pagina: 1 },
    });
  });

  it("combina filtros y normaliza la página", () => {
    expect(
      validarConsultaBandeja(
        {
          q: " PAC-0001 ",
          estado: "programada",
          clave: "6",
          propietario: "gestor_cama",
          desde: "2026-10-01",
          hasta: "2026-10-21",
          tipoMovil: "ATS",
          pagina: "2",
        },
        "operadora",
      ),
    ).toEqual({
      ok: true,
      filtros: {
        q: "PAC-0001",
        estado: "programada",
        claveId: 6,
        propietario: "gestor_cama",
        desde: "2026-10-01",
        hasta: "2026-10-21",
        tipoMovil: "ATS",
        pagina: 2,
      },
    });
  });

  it("rechaza cada campo inválido con su mensaje", () => {
    expect(errorDe({ q: "Paciente Sintético" }, "operadora")).toEqual([
      { campo: "q", mensaje: MENSAJES_ERROR_BANDEJA.q },
    ]);
    expect(errorDe({ q: "00.000.000-0" }, "operadora")).toEqual([
      { campo: "q", mensaje: MENSAJES_ERROR_BANDEJA.q },
    ]);
    expect(errorDe({ q: "12345678901" }, "operadora")).toEqual([
      { campo: "q", mensaje: MENSAJES_ERROR_BANDEJA.q },
    ]);
    expect(errorDe({ estado: "inventado" }, "operadora")).toEqual([
      { campo: "estado", mensaje: MENSAJES_ERROR_BANDEJA.estado_invalido },
    ]);
    expect(errorDe({ tipoMovil: "ZZZ" }, "operadora")).toEqual([
      { campo: "tipoMovil", mensaje: "Seleccione un tipo de móvil válido (ATS, BAS o AVA)." },
    ]);
    expect(errorDe({ clave: "0" }, "operadora")).toEqual([
      { campo: "clave", mensaje: MENSAJES_ERROR_BANDEJA.clave_invalida },
    ]);
    expect(errorDe({ clave: "abc" }, "operadora")).toEqual([
      { campo: "clave", mensaje: MENSAJES_ERROR_BANDEJA.clave_invalida },
    ]);
    expect(errorDe({ clave: "32768" }, "operadora")).toEqual([
      { campo: "clave", mensaje: MENSAJES_ERROR_BANDEJA.clave_invalida },
    ]);
    expect(errorDe({ propietario: "operadora" }, "gestor_cama")).toEqual([
      { campo: "propietario", mensaje: MENSAJES_ERROR_BANDEJA.propietario_invalido },
    ]);
    expect(errorDe({ desde: "2026-02-30" }, "operadora")).toEqual([
      { campo: "desde", mensaje: MENSAJES_ERROR_BANDEJA.fecha_invalida },
    ]);
    expect(errorDe({ desde: "2026-10-02", hasta: "2026-10-01" }, "operadora")).toEqual([
      { campo: "hasta", mensaje: MENSAJES_ERROR_BANDEJA.fecha_hasta_anterior },
    ]);
    expect(errorDe({ pagina: "0" }, "operadora")).toEqual([
      { campo: "pagina", mensaje: MENSAJES_ERROR_BANDEJA.pagina_invalida },
    ]);
    expect(errorDe({ pagina: "abc" }, "operadora")).toEqual([
      { campo: "pagina", mensaje: MENSAJES_ERROR_BANDEJA.pagina_invalida },
    ]);
  });

  it("acepta solo los tipos de móvil del catálogo", () => {
    for (const tipoMovil of VEHICLE_TYPES) {
      expect(validarConsultaBandeja({ tipoMovil }, "jefatura")).toMatchObject({
        ok: true,
        filtros: { tipoMovil },
      });
    }
  });
});

describe("fechas de Chile", () => {
  it("interpreta el día completo en America/Santiago, con y sin horario de verano", () => {
    expect(inicioDiaChile("2026-10-21")).toBe("2026-10-21T03:00:00.000Z");
    expect(finDiaChile("2026-10-21")).toBe("2026-10-22T03:00:00.000Z");
    expect(inicioDiaChile("2026-07-15")).toBe("2026-07-15T04:00:00.000Z");
    expect(finDiaChile("2026-07-15")).toBe("2026-07-16T04:00:00.000Z");
    expect(finDiaChile("2026-12-31")).toBe("2027-01-01T03:00:00.000Z");
    // Transiciones DST en Chile (otoño 2026-04-05 y primavera 2026-09-06):
    expect(inicioDiaChile("2026-04-05")).toBe("2026-04-05T04:00:00.000Z");
    expect(finDiaChile("2026-04-04")).toBe("2026-04-05T04:00:00.000Z");
    expect(inicioDiaChile("2026-09-06")).toBe("2026-09-06T04:00:00.000Z");
    expect(finDiaChile("2026-09-05")).toBe("2026-09-06T04:00:00.000Z");
  });
});

describe("tiempoTranscurrido", () => {
  const ahora = new Date("2026-10-23T12:00:00.000Z");

  it("muestra menos de un minuto para duraciones inferiores a 60 segundos", () => {
    expect(tiempoTranscurrido("2026-10-23T11:59:30.000Z", ahora)).toBe("Menos de 1 min");
  });

  it("muestra minutos completos", () => {
    expect(tiempoTranscurrido("2026-10-23T11:48:00.000Z", ahora)).toBe("12 min");
  });

  it("muestra horas y minutos", () => {
    expect(tiempoTranscurrido("2026-10-23T08:48:00.000Z", ahora)).toBe("3 h 12 min");
  });

  it("muestra días y horas", () => {
    expect(tiempoTranscurrido("2026-10-21T08:00:00.000Z", ahora)).toBe("2 d 4 h");
  });

  it("no muestra una duración negativa para una fecha futura", () => {
    expect(tiempoTranscurrido("2026-10-23T12:01:00.000Z", ahora)).toBe("Menos de 1 min");
  });
});

describe("suspensionPendienteVisible", () => {
  it("muestra la suspensión pendiente solo a la operadora", () => {
    const enRuta = { ...filaBandeja(), estado: "en_curso" as const, suspensionPendiente: true };
    expect(suspensionPendienteVisible(enRuta, "operadora")).toBe(true);
    expect(suspensionPendienteVisible(enRuta, "jefatura")).toBe(false);
    expect(suspensionPendienteVisible({ ...enRuta, suspensionPendiente: false }, "operadora")).toBe(false);
  });
});

describe("resumenCambios", () => {
  it("cuenta solicitudes nuevas", () => {
    expect(resumenCambios([], [filaBandeja()])).toBe(1);
  });

  it("cuenta cambios de estado aunque conserve propietario", () => {
    expect(resumenCambios([filaBandeja()], [filaBandeja({ estado: "programada" })])).toBe(1);
  });

  it("cuenta cambios de propietario derivados del estado", () => {
    expect(resumenCambios([filaBandeja()], [filaBandeja({ estado: "en_gestion_cama" })])).toBe(1);
  });

  it("no cuenta filas sin cambios", () => {
    expect(resumenCambios([filaBandeja()], [filaBandeja()])).toBe(0);
  });

  it("cuenta la suspensión pendiente nueva aunque la fila conserve estado y propietario", () => {
    expect(resumenCambios([filaBandeja()], [filaBandeja({ suspensionPendiente: true })])).toBe(1);
  });
});

describe("paginación y consulta", () => {
  it("usa 20 por página", () => {
    expect(TAMANO_PAGINA).toBe(20);
    expect(paginasBandeja(0)).toBe(1);
    expect(paginasBandeja(20)).toBe(1);
    expect(paginasBandeja(21)).toBe(2);
    expect(paginasBandeja(41)).toBe(3);
    expect(rangoBandeja(1)).toEqual({ desde: 0, hasta: 19 });
    expect(rangoBandeja(2)).toEqual({ desde: 20, hasta: 39 });
  });

  it("conserva los filtros y quita la página", () => {
    expect(consultaSinPagina(new URLSearchParams("q=6001&estado=&propietario=todas&pagina=2"))).toBe(
      "q=6001&propietario=todas",
    );
    expect(consultaSinPagina(new URLSearchParams(""))).toBe("");
    expect(consultaSinPagina(new URLSearchParams("pagina=3"))).toBe("");
  });

  it("declara el respaldo por debajo de 60 s", () => {
    expect(INTERVALO_RESPALDO_MS).toBe(30_000);
    expect(INTERVALO_RESPALDO_MS).toBeLessThan(60_000);
  });
});

describe("propietarios y grupos", () => {
  it("ofrece opciones coherentes con el rol", () => {
    expect(opcionesPropietario("operadora").map((opcion) => opcion.valor)).toEqual([
      "operadora",
      "gestor_cama",
      "tripulacion",
      "todas",
    ]);
    expect(opcionesPropietario("gestor_cama").map((opcion) => opcion.valor)).toEqual([
      "gestor_cama",
      "todas",
    ]);
    expect(opcionesPropietario("jefatura").map((opcion) => opcion.valor)).toEqual([
      "todas",
      "operadora",
      "gestor_cama",
      "tripulacion",
    ]);
    expect(opcionesPropietario("tripulacion")).toEqual([]);
    expect(propietarioPorDefecto("operadora")).toBe("operadora");
    expect(propietarioPorDefecto("gestor_cama")).toBe("gestor_cama");
    expect(propietarioPorDefecto("jefatura")).toBe("todas");
    expect(propietarioPorDefecto("admin")).toBe("todas");
    expect(propietarioPorDefecto("auditor")).toBe("todas");
  });

  it("filtra los estados por propietario", () => {
    expect(estadosDePropietario("operadora")).toEqual(["registrada", "programada", "suspendida"]);
    expect(estadosDePropietario("gestor_cama")).toEqual(["en_gestion_cama"]);
    expect(estadosDePropietario("tripulacion")).toEqual(["despachada", "en_curso", "entregada"]);
    expect(estadosDePropietario("todas")).toBeUndefined();
  });

  it("asigna cada estado a su grupo visual", () => {
    expect(GRUPO_ESTADO).toEqual({
      registrada: "pendiente",
      en_gestion_cama: "pendiente",
      programada: "activo",
      despachada: "activo",
      en_curso: "activo",
      entregada: "finalizado",
      cerrada: "finalizado",
      suspendida: "alerta",
      rechazada: "alerta",
    });
  });
});
