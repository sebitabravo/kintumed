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
  tipo: "cerrar_atencion",
  ocurridoEn: FECHA,
  datos: {},
  ...cambios,
});

describe("sync de cierre (KIN-025, CU-21, RF-38)", () => {
  it("acepta el cierre con datos vacíos y lo clasifica como cerrar_atencion", () => {
    const resultado = validarPayloadEventoSync(crearEvento(1));
    expect(resultado).toEqual({ ok: true, operacion: { clase: "cerrar_atencion" } });
  });

  it("rechaza cualquier dato dentro del evento de cierre", () => {
    const resultado = validarPayloadEventoSync(crearEvento(2, { datos: { nota: "texto libre" } }));
    expect(resultado).toEqual({ ok: false, codigo: "dato_invalido" });
  });

  it("rechaza en el lote, con 400, una clave de datos en el cierre", () => {
    const entrada = { eventos: [crearEvento(3, { datos: { nota: "x" } })] };
    expect(evaluarEntradaSync(entrada, { id: USUARIO_ID, rol: "tripulacion" })).toEqual({
      ok: false,
      status: 400,
      codigo: "datos_invalidos",
    });
  });

  it("deja pasar el lote con un cierre válido a la tripulación", () => {
    const entrada = { eventos: [crearEvento(4)] };
    expect(evaluarEntradaSync(entrada, { id: USUARIO_ID, rol: "tripulacion" }).ok).toBe(true);
  });

  it("rechaza el cierre de un rol ajeno", () => {
    const entrada = { eventos: [crearEvento(5)] };
    expect(evaluarEntradaSync(entrada, { id: USUARIO_ID, rol: "operadora" })).toMatchObject({
      ok: false,
      status: 403,
    });
  });
});

describe("traducción de errores de cierre (KIN-025, CU-23)", () => {
  it("responde 409 cierre_incompleto para que la PWA liste lo que falta", () => {
    expect(traducirErrorSync({ code: "P0001", message: "cierre_incompleto" })).toEqual({
      status: 409,
      codigo: "cierre_incompleto",
    });
  });
});
