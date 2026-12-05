import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import {
  MENSAJES_ERROR,
  esquemaAltaSolicitud,
  interpretarRespuestaAlta,
  puedeRegistrarSolicitud,
  revisarPiiAlta,
} from "./alta";

const ALTA_VALIDA = {
  claveId: 30001,
  viaIngresoId: 30002,
  servicioOrigenId: 30003,
  destinoSolicitadoId: 30004,
  tipoMovilReqId: 30005,
  pacienteCodigo: "PAC-0001",
};

describe("esquemaAltaSolicitud", () => {
  it("acepta el alta mínima y recorta espacios", () => {
    const resultado = esquemaAltaSolicitud.safeParse({
      ...ALTA_VALIDA,
      pacienteCodigo: "  PAC-0001  ",
      salaCamaOrigen: " Sala 4 ",
      observaciones: "",
    });

    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data.pacienteCodigo).toBe("PAC-0001");
    expect(resultado.data.salaCamaOrigen).toBe("Sala 4");
    expect(resultado.data.observaciones).toBeNull();
  });

  it("normaliza los campos opcionales ausentes o vacíos a nulo", () => {
    const resultado = esquemaAltaSolicitud.safeParse({ ...ALTA_VALIDA, salaCamaOrigen: null });

    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data.salaCamaOrigen).toBeNull();
    expect(resultado.data.observaciones).toBeNull();
  });

  it("rechaza códigos de paciente que no son sintéticos", () => {
    for (const codigo of ["P-1", "pac-1", "PAC-", "PAC-012345678901", "PAC-00a1"]) {
      expect(esquemaAltaSolicitud.safeParse({ ...ALTA_VALIDA, pacienteCodigo: codigo }).success).toBe(false);
    }
  });

  it("rechaza ids fuera del rango smallint y textos que exceden el esquema", () => {
    for (const claveId of [0, 32768, 1.5]) {
      expect(esquemaAltaSolicitud.safeParse({ ...ALTA_VALIDA, claveId }).success).toBe(false);
    }

    const sala = esquemaAltaSolicitud.safeParse({ ...ALTA_VALIDA, salaCamaOrigen: "S".repeat(21) });
    const observaciones = esquemaAltaSolicitud.safeParse({ ...ALTA_VALIDA, observaciones: "a".repeat(2001) });
    expect(sala.success).toBe(false);
    expect(observaciones.success).toBe(false);
  });
});

describe("puedeRegistrarSolicitud", () => {
  it("solo la operadora registra solicitudes", () => {
    for (const rol of USER_ROLES) {
      expect(puedeRegistrarSolicitud(rol)).toBe(rol === "operadora");
    }
  });
});

describe("revisarPiiAlta", () => {
  it("reúne hallazgos de observaciones y sala/cama", () => {
    const hallazgos = revisarPiiAlta({
      observaciones: "referencia 00.000.000-0",
      salaCamaOrigen: "paciente Juan Pérez",
    });

    expect(hallazgos).toEqual([
      { campo: "observaciones", tipo: "run", fragmento: "00.000.000-0" },
      { campo: "salaCamaOrigen", tipo: "nombre", fragmento: "Juan Pérez" },
    ]);

    expect(revisarPiiAlta({ observaciones: null, salaCamaOrigen: null })).toEqual([]);
  });
});

describe("interpretarRespuestaAlta", () => {
  it("reconoce el alta exitosa con su identificador para abrir el detalle", () => {
    expect(interpretarRespuestaAlta({ estado: 201, cuerpo: { ok: true, id: "uuid", folio: 10001 } })).toEqual({
      tipo: "exito",
      id: "uuid",
      folio: 10001,
    });
  });

  it("no acepta un alta sin identificador", () => {
    expect(interpretarRespuestaAlta({ estado: 201, cuerpo: { ok: true, folio: 10001 } })).toEqual({
      tipo: "error",
      mensaje: MENSAJES_ERROR.error_interno,
    });
  });

  it("devuelve los hallazgos de PII del servidor", () => {
    const hallazgos = [{ campo: "observaciones", tipo: "run" as const, fragmento: "00.000.000-0" }];

    expect(interpretarRespuestaAlta({ estado: 422, cuerpo: { error: "posible_pii", hallazgos } })).toEqual({
      tipo: "pii",
      hallazgos,
    });
  });

  it("no confía en hallazgos malformados", () => {
    expect(interpretarRespuestaAlta({ estado: 422, cuerpo: { error: "posible_pii", hallazgos: "x" } })).toEqual({
      tipo: "pii",
      hallazgos: [],
    });
  });

  it("traduce el rol no autorizado", () => {
    expect(interpretarRespuestaAlta({ estado: 403, cuerpo: { error: "rol_no_autorizado" } })).toEqual({
      tipo: "error",
      mensaje: MENSAJES_ERROR.rol_no_autorizado,
    });
  });

  it("detecta la sesión vencida por el redirect a login", () => {
    expect(interpretarRespuestaAlta({ estado: 200, cuerpo: null, redirigidoALogin: true })).toEqual({
      tipo: "error",
      mensaje: MENSAJES_ERROR.sesion_requerida,
    });
  });

  it("cae al mensaje genérico con cuerpos desconocidos", () => {
    const respuestas = [
      { estado: 500, cuerpo: "<html>" },
      { estado: 201, cuerpo: { ok: true, folio: "10001" } },
      { estado: 400, cuerpo: undefined },
      { estado: 403, cuerpo: { error: "codigo_futuro" } },
    ];

    for (const respuesta of respuestas) {
      expect(interpretarRespuestaAlta(respuesta)).toEqual({
        tipo: "error",
        mensaje: MENSAJES_ERROR.error_interno,
      });
    }
  });
});

describe("revisarPiiAlta: nombres sin marcador en observaciones (D-57)", () => {
  it("marca un nombre sin marcador en las observaciones", () => {
    expect(revisarPiiAlta({ observaciones: "Juan Perez llegó estable" })).toEqual([
      { campo: "observaciones", tipo: "nombre", fragmento: "Juan Perez" },
    ]);
  });

  it("no marca dos palabras de cargo ni la sala de origen", () => {
    expect(
      revisarPiiAlta({ observaciones: "Jefe Turno coordinó el traslado", salaCamaOrigen: "Sala Cuidados" }),
    ).toEqual([]);
  });
});

describe("MENSAJES_ERROR (registro formal de usted)", () => {
  it("el error interno pide reintentar con «Intente», igual que el formulario", () => {
    expect(MENSAJES_ERROR.error_interno).toBe("No se pudo registrar la solicitud. Intente nuevamente.");
  });

  it("ningún mensaje tutea al usuario", () => {
    for (const mensaje of Object.values(MENSAJES_ERROR)) {
      expect(mensaje).not.toMatch(/\b(Revisa|Tu|tu|vuelve|Intenta)\b/);
    }
  });
});
