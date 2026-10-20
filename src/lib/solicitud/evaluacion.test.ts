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

  it("acepta rechazar con motivo y lo normaliza", () => {
    const resultado = esquemaEvaluacion.safeParse({
      solicitudId: SOLICITUD,
      accion: "rechazar",
      motivo: "  No hay cupo en destino  ",
    });

    expect(resultado).toMatchObject({ success: true, data: { motivo: "No hay cupo en destino" } });
  });

  it("rechaza el rechazo sin motivo", () => {
    const resultado = esquemaEvaluacion.safeParse({ solicitudId: SOLICITUD, accion: "rechazar", motivo: "   " });

    expect(resultado.success).toBe(false);
  });

  it("rechaza el motivo más largo que el máximo", () => {
    const resultado = esquemaEvaluacion.safeParse({
      solicitudId: SOLICITUD,
      accion: "rechazar",
      motivo: "a".repeat(MOTIVO_RECHAZO_MAX + 1),
    });

    expect(resultado.success).toBe(false);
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
      esquemaEvaluacion.safeParse({ solicitudId: SOLICITUD, accion: "rechazar", motivo: "x", estado: "cerrada" })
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
  it("marca un motivo con apariencia de RUN y deja pasar un motivo limpio", () => {
    const hallazgos = revisarPiiEvaluacion({ motivo: "No factible: paciente 12.345.678-5" });

    expect(hallazgos.map(({ tipo }) => tipo)).toEqual(["run"]);
    expect(revisarPiiEvaluacion({ motivo: "No hay cupo en destino" })).toEqual([]);
    expect(revisarPiiEvaluacion({ motivo: null })).toEqual([]);
  });
});

describe("accionesDisponibles", () => {
  it("ofrece evaluar y rechazar a una clave de cama, y programar a una clave sin cama", () => {
    expect(accionesDisponibles("registrada", 4)).toEqual(["evaluar", "rechazar"]);
    expect(accionesDisponibles("registrada", 6)).toEqual(["programar", "rechazar"]);
  });

  it("no ofrece ninguna acción fuera de registrada o sin clave conocida", () => {
    expect(accionesDisponibles("programada", 6)).toEqual([]);
    expect(accionesDisponibles("rechazada", 6)).toEqual([]);
    expect(accionesDisponibles("registrada", null)).toEqual([]);
    expect(accionesDisponibles(null, 6)).toEqual([]);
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
    [{ code: "P0001", message: "motivo_largo" }, 422, "motivo_largo"],
    [{ code: "P0001", message: "motivo_con_pii" }, 422, "motivo_con_pii"],
    [{ code: "P0001", message: "detalle de la base" }, 422, "dato_invalido"],
    [{ code: "23503", message: "violacion de clave foranea" }, 422, "dato_invalido"],
    [{ code: "23514", message: "violacion de check" }, 422, "dato_invalido"],
    [{ code: "XX000", message: "secreto" }, 500, "error_interno"],
    [{}, 500, "error_interno"],
  ])("traduce %o a HTTP %i con %s", (error, status, codigo) => {
    expect(traducirErrorEvaluacion(error)).toEqual({ status, codigo });
  });
});
