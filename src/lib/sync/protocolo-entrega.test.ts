import { describe, expect, it } from "vitest";
import { evaluarEntradaSync, traducirErrorSync, validarPayloadEventoSync, type EventoSync } from "./protocolo";

const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const ATENCION_ID = "550e8400-e29b-41d4-a716-446655440010";
const FECHA = "2026-10-31T12:00:00.000Z";

const crearEvento = (indice: number, cambios: Partial<EventoSync> = {}): EventoSync => ({
  id: `550e8400-e29b-41d4-a716-44665544${String(indice).padStart(4, "0")}`,
  usuarioId: USUARIO_ID,
  agregado: "atencion",
  agregadoId: ATENCION_ID,
  tipo: "entrega",
  ocurridoEn: FECHA,
  datos: {
    recintoId: 3,
    receptorNombre: "Ana Sintética",
    receptorCargo: "Enfermera sintética",
    conforme: true,
  },
  ...cambios,
});

describe("sync de entrega (KIN-020, CU-20)", () => {
  it("acepta una entrega con receptor sintético y la clasifica como entrega", () => {
    const resultado = validarPayloadEventoSync(crearEvento(1));
    expect(resultado.ok).toBe(true);
    if (resultado.ok) expect(resultado.operacion.clase).toBe("entrega");
  });

  it("rechaza un RUT en el nombre con dato_invalido", () => {
    const resultado = validarPayloadEventoSync(
      crearEvento(2, {
        datos: { recintoId: 3, receptorNombre: "12.345.678-5", receptorCargo: "Enfermera", conforme: true },
      }),
    );
    expect(resultado).toEqual({ ok: false, codigo: "dato_invalido" });
  });

  it("rechaza texto libre fuera de las claves de entrega en el lote con 400", () => {
    const entrada = {
      eventos: [
        crearEvento(3, {
          datos: {
            recintoId: 3,
            receptorNombre: "Ana",
            receptorCargo: "Enfermera",
            conforme: true,
            observacion: "texto libre",
          },
        }),
      ],
    };
    expect(evaluarEntradaSync(entrada, { id: USUARIO_ID, rol: "tripulacion" }).ok).toBe(false);
  });
});

describe("traducción de errores de entrega (KIN-020)", () => {
  it("responde 404 si el recinto no existe", () => {
    expect(traducirErrorSync({ code: "P0002", message: "recinto_no_encontrado" })).toEqual({
      status: 404,
      codigo: "recinto_no_encontrado",
    });
  });

  it("responde 422 si el recinto está inactivo, sin 500", () => {
    expect(traducirErrorSync({ code: "P0001", message: "catalogo_inactivo" })).toEqual({
      status: 422,
      codigo: "catalogo_inactivo",
    });
  });

  it("responde 409 si la atención ya tiene entrega registrada con otro UUID", () => {
    expect(traducirErrorSync({ code: "P0001", message: "entrega_duplicada" })).toEqual({
      status: 409,
      codigo: "entrega_duplicada",
    });
  });
});
