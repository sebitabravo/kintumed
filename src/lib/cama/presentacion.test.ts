import { describe, expect, it } from "vitest";
import {
  construirPayloadIntento,
  camposVisiblesIntento,
  ETIQUETA_ESTADO,
  ETIQUETA_RESULTADO,
  MENSAJES_ERROR_CAMA,
} from "./presentacion";

describe("presentación de gestión de cama", () => {
  it("presenta estados y resultados sin exponer identificadores técnicos", () => {
    expect(ETIQUETA_ESTADO.en_gestion_cama).toBe("En gestión de cama");
    expect(ETIQUETA_ESTADO.programada).toBe("Programada");
    expect(ETIQUETA_ESTADO.suspendida).toBe("Suspendida");
    expect(ETIQUETA_ESTADO.rechazada).toBe("Estado no disponible");
    expect(ETIQUETA_RESULTADO).toEqual({
      aceptada: "Aceptada",
      rechazada: "Rechazada",
      sin_respuesta: "Sin respuesta",
    });
  });

  it("define un mensaje en español para cada código y un fallback seguro", () => {
    const codigos = [
      "sesion_requerida", "rol_no_autorizado", "origen_invalido", "datos_invalidos",
      "posible_pii", "solicitud_no_encontrada", "estado_invalido", "clave_no_requiere_cama",
      "resultado_invalido", "receptor_requerido", "receptor_no_aplica", "servicio_requerido",
      "servicio_no_aplica", "sin_intentos", "dato_invalido", "conflicto", "error_interno",
    ];

    for (const codigo of codigos) {
      expect(MENSAJES_ERROR_CAMA[codigo], codigo).toBeTruthy();
    }
    expect(MENSAJES_ERROR_CAMA["codigo_desconocido"]).toBe("No se pudo registrar. Intente nuevamente.");
  });

  it("construye el payload válido de un intento aceptado", () => {
    const resultado = construirPayloadIntento(
      {
        recintoId: "30001",
        resultado: "aceptada",
        receptorCargo: "Enfermera de turno",
        servicioSalaCama: "Servicio demo alfa, sala 2, cama 3",
      },
      "550e8400-e29b-41d4-a716-446655440000",
    );

    expect(resultado).toEqual({
      ok: true,
      datos: {
        solicitudId: "550e8400-e29b-41d4-a716-446655440000",
        recintoId: 30001,
        resultado: "aceptada",
        receptorCargo: "Enfermera de turno",
        servicioSalaCama: "Servicio demo alfa, sala 2, cama 3",
      },
    });
  });

  it("asocia un único error al servicio faltante", () => {
    const resultado = construirPayloadIntento(
      { recintoId: "30001", resultado: "aceptada", receptorCargo: "Enfermera de turno" },
      "550e8400-e29b-41d4-a716-446655440000",
    );

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(Object.keys(resultado.errores)).toEqual(["servicioSalaCama"]);
      expect(resultado.errores.servicioSalaCama).toBeTruthy();
    }
  });

  it("explica qué falta cuando el recinto y el resultado están vacíos", () => {
    const resultado = construirPayloadIntento(
      { recintoId: "", resultado: "" },
      "550e8400-e29b-41d4-a716-446655440000",
    );

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.errores.recintoId).toBe("Seleccione un recinto.");
      expect(resultado.errores.resultado).toBe("Seleccione un resultado.");
    }
  });

  it("decide qué campos dependen del resultado del intento", () => {
    expect(camposVisiblesIntento("aceptada")).toEqual({ receptorCargo: true, servicioSalaCama: true });
    expect(camposVisiblesIntento("rechazada")).toEqual({ receptorCargo: true, servicioSalaCama: false });
    expect(camposVisiblesIntento("sin_respuesta")).toEqual({ receptorCargo: false, servicioSalaCama: false });
  });
});
