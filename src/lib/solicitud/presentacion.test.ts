import { describe, expect, it } from "vitest";
import { REQUEST_STATES } from "../../db/enums.ts";
import {
  ETIQUETA_ACCION_EVALUACION,
  ETIQUETA_ESTADO_SOLICITUD,
  MENSAJES_ERROR_EVALUACION,
  construirPayloadEvaluacion,
  esFechaPasada,
  etiquetaEstadoSolicitud,
  mensajeErrorEvaluacion,
  prepararEnvioEvaluacion,
} from "./presentacion.ts";

const SOLICITUD = "00000000-0000-4000-8000-000000000001";

describe("ETIQUETA_ACCION_EVALUACION", () => {
  it("describe las tres acciones sin nombres técnicos", () => {
    expect(ETIQUETA_ACCION_EVALUACION).toEqual({
      evaluar: "Evaluar factibilidad",
      programar: "Programar traslado",
      rechazar: "Rechazar solicitud",
    });
  });
});

describe("MENSAJES_ERROR_EVALUACION", () => {
  it("tiene mensaje propio para cada código y deja el desconocido al respaldo de la vista", () => {
    expect(MENSAJES_ERROR_EVALUACION.estado_invalido).toBe(
      "La solicitud ya no está disponible para esta acción.",
    );
    expect(MENSAJES_ERROR_EVALUACION.motivo_requerido).toBe("Ingrese el motivo del rechazo.");
    expect(MENSAJES_ERROR_EVALUACION.programada_para_requerido).toBe(
      "Indique la fecha y hora de la programación.",
    );
    expect(MENSAJES_ERROR_EVALUACION.clave_no_programable).toBe(
      "La clave de la solicitud requiere gestión de cama.",
    );
    expect(MENSAJES_ERROR_EVALUACION.clave_no_evaluable).toBe(
      "Solo las solicitudes de cama se derivan a gestión de cama.",
    );
    expect(MENSAJES_ERROR_EVALUACION.accion_invalida).toBe("Seleccione una acción disponible.");
    expect(MENSAJES_ERROR_EVALUACION.programada_para_invalida).toBe(
      "Indique una fecha y hora válidas.",
    );
    expect(MENSAJES_ERROR_EVALUACION.motivo_largo).toBe("Reduzca el motivo a 200 caracteres como máximo.");
    expect(MENSAJES_ERROR_EVALUACION.otro_codigo).toBeUndefined();
  });

  it("explica que el motivo rechazado contiene datos personales", () => {
    expect(MENSAJES_ERROR_EVALUACION.motivo_con_pii).toBe(
      "El motivo contiene datos personales. Quite nombres o RUT; use solo datos sintéticos.",
    );
  });
});

describe("mensajeErrorEvaluacion", () => {
  it("no devuelve mensajes para claves heredadas del objeto", () => {
    for (const codigo of ["constructor", "toString", "__proto__"]) {
      expect(mensajeErrorEvaluacion(codigo)).toBeUndefined();
    }
  });
});

describe("esFechaPasada", () => {
  const ahora = new Date("2026-10-20T12:00:00.000Z");

  it("detecta una fecha anterior y respeta el instante exacto", () => {
    expect(esFechaPasada("2026-10-20T11:59:00.000Z", ahora)).toBe(true);
    expect(esFechaPasada("2026-10-20T12:00:00.000Z", ahora)).toBe(false);
    expect(esFechaPasada("2026-10-20T12:01:00.000Z", ahora)).toBe(false);
  });

  it("compara fechas con desplazamiento horario", () => {
    expect(esFechaPasada("2026-10-20T08:59:00-03:00", ahora)).toBe(true);
    expect(esFechaPasada("2026-10-20T09:01:00-03:00", ahora)).toBe(false);
  });

  it("no advierte cuando el valor está vacío o no es una fecha", () => {
    expect(esFechaPasada("", ahora)).toBe(false);
    expect(esFechaPasada("no-es-fecha", ahora)).toBe(false);
  });
});

describe("etiquetaEstadoSolicitud", () => {
  it("etiqueta los nueve estados en español y nunca muestra el nombre técnico", () => {
    expect(ETIQUETA_ESTADO_SOLICITUD).toEqual({
      registrada: "Registrada",
      en_gestion_cama: "En gestión de cama",
      programada: "Programada",
      despachada: "Despachada",
      en_curso: "En curso",
      entregada: "Entregada",
      cerrada: "Cerrada",
      rechazada: "Rechazada",
      suspendida: "Suspendida",
    });

    for (const estado of REQUEST_STATES) {
      expect(etiquetaEstadoSolicitud(estado)).toBe(ETIQUETA_ESTADO_SOLICITUD[estado]);
    }
    expect(etiquetaEstadoSolicitud("estado_futuro")).toBe("Estado no disponible");
  });
});

describe("prepararEnvioEvaluacion", () => {
  it("entrega el payload cuando la acción no usa texto libre", () => {
    expect(prepararEnvioEvaluacion({ accion: "evaluar" }, SOLICITUD)).toEqual({
      tipo: "exito",
      datos: { solicitudId: SOLICITUD, accion: "evaluar" },
    });
    expect(prepararEnvioEvaluacion({ accion: "programar", programadaPara: "2026-10-22T14:00" }, SOLICITUD).tipo).toBe(
      "exito",
    );
  });

  it("entrega el payload de un rechazo con motivo limpio", () => {
    expect(prepararEnvioEvaluacion({ accion: "rechazar", motivo: "No hay cupo" }, SOLICITUD)).toEqual({
      tipo: "exito",
      datos: { solicitudId: SOLICITUD, accion: "rechazar", motivo: "No hay cupo" },
    });
  });

  it("detiene el envío cuando el motivo parece un dato personal (D-42)", () => {
    const resultado = prepararEnvioEvaluacion(
      { accion: "rechazar", motivo: "No factible: paciente 12.345.678-5" },
      SOLICITUD,
    );

    expect(resultado.tipo).toBe("pii");
  });

  it("detiene el envío cuando el motivo lleva el nombre del paciente (D-42)", () => {
    const resultado = prepararEnvioEvaluacion(
      { accion: "rechazar", motivo: "No factible para paciente Juan Pérez" },
      SOLICITUD,
    );

    expect(resultado.tipo).toBe("pii");
  });

  it("detiene el envío con un tratamiento en mayúscula y punto", () => {
    const resultado = prepararEnvioEvaluacion({ accion: "rechazar", motivo: "Sra. María" }, SOLICITUD);

    expect(resultado.tipo).toBe("pii");
  });

  it("no revisa el motivo cuando la acción elegida no lo usa", () => {
    expect(prepararEnvioEvaluacion({ accion: "evaluar", motivo: "12.345.678-5" }, SOLICITUD).tipo).toBe("exito");
  });

  it("devuelve los errores por campo antes de mirar el motivo", () => {
    expect(prepararEnvioEvaluacion({ accion: "rechazar", motivo: "  " }, SOLICITUD)).toEqual({
      tipo: "datos",
      errores: { motivo: "Ingrese el motivo del rechazo." },
    });
  });
});

describe("construirPayloadEvaluacion", () => {
  it("arma evaluar sin datos de la transición", () => {
    expect(construirPayloadEvaluacion({ accion: "evaluar" }, SOLICITUD)).toEqual({
      ok: true,
      datos: { solicitudId: SOLICITUD, accion: "evaluar" },
    });
  });

  it("convierte la fecha con desfase a ISO en UTC", () => {
    const resultado = construirPayloadEvaluacion(
      { accion: "programar", programadaPara: "2026-10-20T12:00:00-03:00" },
      SOLICITUD,
    );

    expect(resultado).toEqual({
      ok: true,
      datos: { solicitudId: SOLICITUD, accion: "programar", programadaPara: "2026-10-20T15:00:00.000Z" },
    });
  });

  it("acepta la fecha local que entrega el campo de hora del navegador", () => {
    const resultado = construirPayloadEvaluacion(
      { accion: "programar", programadaPara: "2026-10-20T15:00" },
      SOLICITUD,
    );

    expect(resultado.ok).toBe(true);
  });

  it("rechaza con el motivo ingresado", () => {
    expect(construirPayloadEvaluacion({ accion: "rechazar", motivo: "No hay cupo" }, SOLICITUD)).toEqual({
      ok: true,
      datos: { solicitudId: SOLICITUD, accion: "rechazar", motivo: "No hay cupo" },
    });
  });

  it("devuelve errores por campo: sin acción, sin fecha, sin motivo y motivo largo", () => {
    expect(construirPayloadEvaluacion({}, SOLICITUD)).toEqual({
      ok: false,
      errores: { accion: "Seleccione una acción disponible." },
    });
    expect(construirPayloadEvaluacion({ accion: "programar", programadaPara: "" }, SOLICITUD)).toEqual({
      ok: false,
      errores: { programadaPara: "Indique la fecha y hora de la programación." },
    });
    expect(construirPayloadEvaluacion({ accion: "programar", programadaPara: "20/10/2026" }, SOLICITUD)).toEqual({
      ok: false,
      errores: { programadaPara: "Indique una fecha y hora válidas." },
    });
    expect(construirPayloadEvaluacion({ accion: "rechazar", motivo: "   " }, SOLICITUD)).toEqual({
      ok: false,
      errores: { motivo: "Ingrese el motivo del rechazo." },
    });
    expect(construirPayloadEvaluacion({ accion: "rechazar", motivo: "a".repeat(201) }, SOLICITUD)).toEqual({
      ok: false,
      errores: { motivo: "Reduzca el motivo a 200 caracteres como máximo." },
    });
  });

  it("no envía el motivo ni la fecha cuando la acción no los usa", () => {
    expect(construirPayloadEvaluacion({ accion: "evaluar", motivo: "No hay cupo" }, SOLICITUD)).toEqual({
      ok: true,
      datos: { solicitudId: SOLICITUD, accion: "evaluar" },
    });
    expect(
      construirPayloadEvaluacion({ accion: "rechazar", motivo: "No hay cupo", programadaPara: "" }, SOLICITUD),
    ).toEqual({ ok: true, datos: { solicitudId: SOLICITUD, accion: "rechazar", motivo: "No hay cupo" } });
  });
});
