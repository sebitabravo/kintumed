import { describe, expect, it } from "vitest";
import { evaluarEntradaSync, validarPayloadEventoSync, type EventoSync } from "./protocolo";

const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const ATENCION_ID = "550e8400-e29b-41d4-a716-446655440010";
const FECHA = "2026-10-31T12:00:00.000Z";

const crearEvento = (indice: number, cambios: Partial<EventoSync> = {}): EventoSync => ({
  id: `550e8400-e29b-41d4-a716-44665544${String(indice).padStart(4, "0")}`,
  usuarioId: USUARIO_ID,
  agregado: "atencion",
  agregadoId: ATENCION_ID,
  tipo: "incidente",
  ocurridoEn: FECHA,
  datos: { tipoIncidenteId: 3, impideContinuar: false },
  ...cambios,
});

describe("sync de incidente (KIN-019, CU-19)", () => {
  it("acepta un incidente con tipo de catálogo e impideContinuar", () => {
    const resultado = validarPayloadEventoSync(crearEvento(1));
    expect(resultado.ok).toBe(true);
    if (resultado.ok) expect(resultado.operacion.clase).toBe("incidente");
  });

  it("rechaza texto libre en descripcion con dato_invalido", () => {
    const resultado = validarPayloadEventoSync(
      crearEvento(2, { datos: { tipoIncidenteId: 3, impideContinuar: false, descripcion: "x" } }),
    );
    expect(resultado).toEqual({ ok: false, codigo: "dato_invalido" });
  });

  it("rechaza el lote con 400 si descripcion aparece en datos", () => {
    const entrada = {
      eventos: [
        crearEvento(3, { datos: { tipoIncidenteId: 3, impideContinuar: true, descripcion: "x" } }),
      ],
    };
    expect(evaluarEntradaSync(entrada, { id: USUARIO_ID, rol: "tripulacion" }).ok).toBe(false);
  });
});
