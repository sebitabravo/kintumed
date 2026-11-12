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
  tipo: "control_signos",
  ocurridoEn: FECHA,
  datos: { glasgow: 14 },
  ...cambios,
});

describe("sync de control_signos (KIN-019, CU-18)", () => {
  it("acepta control_signos con valores en rango y lo clasifica como control", () => {
    const resultado = validarPayloadEventoSync(crearEvento(1, { datos: { glasgow: 14, sat: 96 } }));
    expect(resultado.ok).toBe(true);
    if (resultado.ok) expect(resultado.operacion.clase).toBe("control");
  });

  it("rechaza Glasgow 18 con dato_invalido (CP-07)", () => {
    const resultado = validarPayloadEventoSync(crearEvento(2, { datos: { glasgow: 18 } }));
    expect(resultado).toEqual({ ok: false, codigo: "dato_invalido" });
  });

  it("rechaza SAT 120 con dato_invalido (CP-07)", () => {
    const resultado = validarPayloadEventoSync(crearEvento(3, { datos: { sat: 120 } }));
    expect(resultado).toEqual({ ok: false, codigo: "dato_invalido" });
  });

  it("rechaza texto libre y alias snake_case en el lote con 400", () => {
    const usuario = { id: USUARIO_ID, rol: "tripulacion" as const };
    const conTextoLibre = { eventos: [crearEvento(4, { datos: { glasgow: 10, nota: "x" } })] };
    const conSnake = { eventos: [crearEvento(5, { datos: { pa_sistolica: 120 } })] };
    expect(evaluarEntradaSync(conTextoLibre, usuario).ok).toBe(false);
    expect(evaluarEntradaSync(conSnake, usuario).ok).toBe(false);
  });
});
