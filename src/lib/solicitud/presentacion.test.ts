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
    expect(MENSAJES_ERROR_EVALUACION.motivo_requerido).toBe("Seleccione un motivo de rechazo.");
    expect(MENSAJES_ERROR_EVALUACION.motivo_no_aplica_a_clave).toBe(
      "Este motivo solo aplica a claves que requieren cama.",
    );
    expect(MENSAJES_ERROR_EVALUACION.observacion_requerida).toBe(
      "Escriba una observación para este motivo.",
    );
    expect(MENSAJES_ERROR_EVALUACION.servicio_no_notificado).toBe(
      "Confirme que el servicio solicitante fue notificado.",
    );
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
    expect(MENSAJES_ERROR_EVALUACION.motivo_rechazo_invalido).toBe(
      "Seleccione un motivo de rechazo válido.",
    );
    expect(MENSAJES_ERROR_EVALUACION.observacion_larga).toBe(
      "Reduzca la observación a 200 caracteres como máximo.",
    );
    expect(MENSAJES_ERROR_EVALUACION.observacion_con_pii).toBe(
      "La observación contiene datos personales. Use solo datos sintéticos.",
    );
    expect(MENSAJES_ERROR_EVALUACION.otro_codigo).toBeUndefined();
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

  it("entrega el payload de un rechazo con un motivo del catálogo", () => {
    expect(
      prepararEnvioEvaluacion(
        { accion: "rechazar", motivoRechazoId: 2, servicioNotificado: true },
        SOLICITUD,
      ),
    ).toEqual({
      tipo: "exito",
      datos: { solicitudId: SOLICITUD, accion: "rechazar", motivoRechazoId: 2, servicioNotificado: true },
    });
  });

  it("exige una observación cuando el motivo seleccionado así lo indica", () => {
    expect(
      prepararEnvioEvaluacion(
        {
          accion: "rechazar",
          motivoRechazoId: 2,
          servicioNotificado: true,
          exigeObservacion: true,
          observacion: "  ",
        },
        SOLICITUD,
      ),
    ).toEqual({ tipo: "datos", errores: { observacion: "Escriba una observación para este motivo." } });
  });

  it("detiene el envío cuando la observación contiene datos personales (D-42)", () => {
    const resultado = prepararEnvioEvaluacion(
      { accion: "rechazar", motivoRechazoId: 2, servicioNotificado: true, observacion: "Sra. María" },
      SOLICITUD,
    );

    expect(resultado.tipo).toBe("pii");
  });

  it("no revisa texto fuera de la observación", () => {
    expect(
      prepararEnvioEvaluacion(
        {
          accion: "rechazar",
          motivoRechazoId: 2,
          servicioNotificado: true,
          observacion: "Sin información adicional",
        },
        SOLICITUD,
      ).tipo,
    ).toBe("exito");
    expect(prepararEnvioEvaluacion({ accion: "evaluar" }, SOLICITUD).tipo).toBe("exito");
  });

  it("devuelve los errores por campo antes de mirar la observación", () => {
    expect(prepararEnvioEvaluacion({ accion: "rechazar", servicioNotificado: true }, SOLICITUD)).toEqual({
      tipo: "datos",
      errores: { motivoRechazoId: "Seleccione un motivo de rechazo." },
    });
    expect(
      prepararEnvioEvaluacion({ accion: "rechazar", motivoRechazoId: 2 }, SOLICITUD),
    ).toEqual({
      tipo: "datos",
      errores: { servicioNotificado: "Confirme que el servicio solicitante fue notificado." },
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

  it("rechaza con el motivo del catálogo y una observación opcional", () => {
    expect(
      construirPayloadEvaluacion(
        {
          accion: "rechazar",
          motivoRechazoId: 3,
          servicioNotificado: true,
          observacion: "Sin disponibilidad",
        },
        SOLICITUD,
      ),
    ).toEqual({
      ok: true,
      datos: {
        solicitudId: SOLICITUD,
        accion: "rechazar",
        motivoRechazoId: 3,
        servicioNotificado: true,
        observacion: "Sin disponibilidad",
      },
    });
  });

  it("devuelve errores por campo: sin acción, sin fecha, sin motivo de catálogo e observación larga", () => {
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
    expect(construirPayloadEvaluacion({ accion: "rechazar", servicioNotificado: true }, SOLICITUD)).toEqual({
      ok: false,
      errores: { motivoRechazoId: "Seleccione un motivo de rechazo." },
    });
    expect(
      construirPayloadEvaluacion(
        { accion: "rechazar", motivoRechazoId: 1, servicioNotificado: true, observacion: "a".repeat(201) },
        SOLICITUD,
      ),
    ).toEqual({
      ok: false,
      errores: { observacion: "Reduzca la observación a 200 caracteres como máximo." },
    });
  });

  it("no envía el motivo ni la fecha cuando la acción no los usa", () => {
    expect(construirPayloadEvaluacion({ accion: "evaluar", observacion: "Sin dato" }, SOLICITUD)).toEqual({
      ok: true,
      datos: { solicitudId: SOLICITUD, accion: "evaluar" },
    });
    expect(
      construirPayloadEvaluacion(
        {
          accion: "rechazar",
          motivoRechazoId: 4,
          servicioNotificado: true,
          observacion: "Sin dato",
          programadaPara: "",
        },
        SOLICITUD,
      ),
    ).toEqual({
      ok: true,
      datos: {
        solicitudId: SOLICITUD,
        accion: "rechazar",
        motivoRechazoId: 4,
        servicioNotificado: true,
        observacion: "Sin dato",
      },
    });
  });
});
