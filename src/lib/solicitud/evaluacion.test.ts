import { describe, expect, it } from "vitest";
import {
  ACCIONES_EVALUACION,
  MOTIVO_RECHAZO_MAX,
  accionesDisponibles,
  puedeEvaluarSolicitud,
  revisarPiiEvaluacion,
  esquemaEvaluacion,
  traducirErrorEvaluacion,
} from "./evaluacion.ts";
import { USER_ROLES } from "../../db/enums.ts";

const SOLICITUD = "00000000-0000-4000-8000-000000000001";

describe("esquemaEvaluacion", () => {
  it("acepta evaluar sin datos de la transición", () => {
    const resultado = esquemaEvaluacion.safeParse({ solicitudId: SOLICITUD, accion: "evaluar" });

    expect(resultado.success).toBe(true);
  });

  it("acepta programar con fecha y zona horaria", () => {
    const resultado = esquemaEvaluacion.safeParse({
      solicitudId: SOLICITUD,
      accion: "programar",
      programadaPara: "2026-10-20T12:00:00-03:00",
    });

    expect(resultado.success).toBe(true);
  });

  it("acepta rechazar con un motivo del catálogo y observación opcional normalizada", () => {
    const resultado = esquemaEvaluacion.safeParse({
      solicitudId: SOLICITUD,
      accion: "rechazar",
      motivoRechazoId: 2,
      servicioNotificado: true,
      observacion: "  No hay cupo en destino  ",
    });

    expect(resultado).toMatchObject({
      success: true,
      data: { motivoRechazoId: 2, servicioNotificado: true, observacion: "No hay cupo en destino" },
    });
  });

  it("pide el motivo cuando falta el identificador del catálogo", () => {
    const resultado = esquemaEvaluacion.safeParse({ solicitudId: SOLICITUD, accion: "rechazar" });

    expect(resultado.success).toBe(false);
    if (!resultado.success) expect(resultado.error.issues[0]?.message).toBe("motivo_requerido");
  });

  it.each([undefined, false])("requiere confirmar la notificación del servicio: %s", (servicioNotificado) => {
    const resultado = esquemaEvaluacion.safeParse({
      solicitudId: SOLICITUD,
      accion: "rechazar",
      motivoRechazoId: 2,
      servicioNotificado,
    });

    expect(resultado.success).toBe(false);
    if (!resultado.success) expect(resultado.error.issues[0]?.message).toBe("servicio_no_notificado");
  });

  it.each([0, 1.5, "2"])("rechaza un identificador de motivo inválido: %s", (motivoRechazoId) => {
    const resultado = esquemaEvaluacion.safeParse({
      solicitudId: SOLICITUD,
      accion: "rechazar",
      motivoRechazoId,
    });

    expect(resultado.success).toBe(false);
    if (!resultado.success) expect(resultado.error.issues[0]?.message).toBe("motivo_rechazo_invalido");
  });

  it("acepta una observación de 200 caracteres y rechaza una más larga", () => {
    expect(
      esquemaEvaluacion.safeParse({
        solicitudId: SOLICITUD,
        accion: "rechazar",
        motivoRechazoId: 1,
        servicioNotificado: true,
        observacion: "a".repeat(200),
      }).success,
    ).toBe(true);
    const resultado = esquemaEvaluacion.safeParse({
      solicitudId: SOLICITUD,
      accion: "rechazar",
      motivoRechazoId: 1,
      servicioNotificado: true,
      observacion: "a".repeat(MOTIVO_RECHAZO_MAX + 1),
    });

    expect(resultado.success).toBe(false);
    if (!resultado.success) expect(resultado.error.issues[0]?.message).toBe("observacion_larga");
  });

  it("rechaza programar sin fecha y con fecha que no es ISO", () => {
    expect(esquemaEvaluacion.safeParse({ solicitudId: SOLICITUD, accion: "programar" }).success).toBe(false);
    expect(
      esquemaEvaluacion.safeParse({
        solicitudId: SOLICITUD,
        accion: "programar",
        programadaPara: "20/10/2026",
      }).success,
    ).toBe(false);
  });

  it("rechaza una acción fuera de la máquina y campos que la acción no usa", () => {
    expect(esquemaEvaluacion.safeParse({ solicitudId: SOLICITUD, accion: "cerrar" }).success).toBe(false);
    expect(
      esquemaEvaluacion.safeParse({
        solicitudId: SOLICITUD,
        accion: "rechazar",
        motivoRechazoId: 2,
        estado: "cerrada",
      })
        .success,
    ).toBe(false);
  });

  it("expone solo las tres acciones de evaluación de la solicitud", () => {
    expect([...ACCIONES_EVALUACION]).toEqual(["evaluar", "programar", "rechazar"]);
  });
});

describe("puedeEvaluarSolicitud", () => {
  it("solo la operadora resuelve una solicitud registrada", () => {
    expect(puedeEvaluarSolicitud("operadora")).toBe(true);
    for (const rol of USER_ROLES.filter((item) => item !== "operadora")) {
      expect(puedeEvaluarSolicitud(rol)).toBe(false);
    }
  });
});

describe("revisarPiiEvaluacion", () => {
  it("revisa la observación y no el identificador del catálogo", () => {
    const hallazgos = revisarPiiEvaluacion({ observacion: "Sra. María" });

    expect(hallazgos.length).toBeGreaterThan(0);
    expect(revisarPiiEvaluacion({ observacion: "Sin información adicional" })).toEqual([]);
    expect(revisarPiiEvaluacion({ observacion: null })).toEqual([]);
  });
});

describe("accionesDisponibles", () => {
  it("ofrece evaluar y rechazar a una clave de cama, y programar a una clave sin cama", () => {
    expect(accionesDisponibles("registrada", true)).toEqual(["evaluar", "rechazar"]);
    expect(accionesDisponibles("registrada", false)).toEqual(["programar", "rechazar"]);
  });

  it("no ofrece ninguna acción fuera de registrada o sin clave conocida", () => {
    expect(accionesDisponibles("programada", false)).toEqual([]);
    expect(accionesDisponibles("rechazada", false)).toEqual([]);
    expect(accionesDisponibles("registrada", null)).toEqual([]);
    expect(accionesDisponibles(null, false)).toEqual([]);
  });
});

describe("traducirErrorEvaluacion", () => {
  it.each([
    [{ code: "42501", message: "rol_no_autorizado" }, 403, "rol_no_autorizado"],
    [{ code: "P0002", message: "solicitud_no_encontrada" }, 404, "solicitud_no_encontrada"],
    [{ code: "P0001", message: "estado_invalido" }, 409, "estado_invalido"],
    [{ code: "P0001", message: "transicion_invalida" }, 409, "estado_invalido"],
    [{ code: "P0001", message: "accion_invalida" }, 422, "accion_invalida"],
    [{ code: "P0001", message: "clave_no_evaluable" }, 422, "clave_no_evaluable"],
    [{ code: "P0001", message: "clave_no_programable" }, 422, "clave_no_programable"],
    [{ code: "P0001", message: "programada_para_requerido" }, 422, "programada_para_requerido"],
    [{ code: "P0001", message: "programada_para_invalida" }, 422, "programada_para_invalida"],
    [{ code: "P0001", message: "motivo_requerido" }, 422, "motivo_requerido"],
    [{ code: "P0001", message: "motivo_rechazo_invalido" }, 422, "motivo_rechazo_invalido"],
    [{ code: "P0001", message: "motivo_no_aplica_a_clave" }, 422, "motivo_no_aplica_a_clave"],
    [{ code: "P0001", message: "observacion_requerida" }, 422, "observacion_requerida"],
    [{ code: "P0001", message: "servicio_no_notificado" }, 422, "servicio_no_notificado"],
    [{ code: "P0001", message: "observacion_larga" }, 422, "observacion_larga"],
    [{ code: "P0001", message: "observacion_con_pii" }, 422, "observacion_con_pii"],
    [{ code: "P0001", message: "detalle de la base" }, 422, "dato_invalido"],
    [{ code: "23503", message: "violacion de clave foranea" }, 422, "dato_invalido"],
    [{ code: "23514", message: "violacion de check" }, 422, "dato_invalido"],
    [{ code: "XX000", message: "secreto" }, 500, "error_interno"],
    [{}, 500, "error_interno"],
  ])("traduce %o a HTTP %i con %s", (error, status, codigo) => {
    expect(traducirErrorEvaluacion(error)).toEqual({ status, codigo });
  });
});

describe("revisarPiiEvaluacion: observación sin marcador (D-57)", () => {
  it("marca un nombre sin marcador en la observación", () => {
    expect(revisarPiiEvaluacion({ observacion: "Juan Perez confirmó" })).toHaveLength(1);
  });
});
