import { describe, expect, it } from "vitest";
import { proximoDespertar, seleccionarLote, type EventoCola } from "./cola";

const AHORA = 1_764_000_000_000;
const ATENCION_A = "550e8400-e29b-41d4-a716-446655440010";
const ATENCION_B = "550e8400-e29b-41d4-a716-446655440011";

const evento = (indice: number, cambios: Partial<EventoCola> = {}): EventoCola => ({
  id: `550e8400-e29b-41d4-a716-44665544${String(indice).padStart(4, "0")}`,
  usuarioId: "550e8400-e29b-41d4-a716-446655440020",
  agregado: "atencion",
  agregadoId: ATENCION_A,
  tipo: "hito_salida",
  ocurridoEn: new Date(AHORA + indice * 1000).toISOString(),
  datos: {},
  estado: "pendiente",
  intentos: 0,
  proximoIntentoEn: AHORA,
  creadoEn: AHORA + indice,
  revision: 0,
  ...cambios,
});

describe("orden de la cola con reintentos (KIN-025, CU-22, D-74)", () => {
  it("no adelanta un evento de la misma atención mientras el anterior espera su reintento", () => {
    const enEspera = evento(1, { proximoIntentoEn: AHORA + 10_000, intentos: 1 });
    const siguiente = evento(2);
    expect(seleccionarLote([siguiente, enEspera], AHORA)).toEqual([]);
  });

  it("no frena a otra atención que sí está vencida", () => {
    const enEspera = evento(1, { proximoIntentoEn: AHORA + 10_000, intentos: 1 });
    const ajena = evento(2, { agregadoId: ATENCION_B });
    expect(seleccionarLote([enEspera, ajena], AHORA).map(({ id }) => id)).toEqual([ajena.id]);
  });

  it("conserva el orden de ocurrencia dentro de la atención cuando todo venció", () => {
    const primero = evento(1);
    const segundo = evento(2);
    expect(seleccionarLote([segundo, primero], AHORA).map(({ id }) => id)).toEqual([primero.id, segundo.id]);
  });

  it("con reintento inmediato (volvió la red) ignora la espera, en orden", () => {
    const enEspera = evento(1, { proximoIntentoEn: AHORA + 10_000, intentos: 1 });
    const siguiente = evento(2);
    const lote = seleccionarLote([siguiente, enEspera], AHORA, { inmediato: true });
    expect(lote.map(({ id }) => id)).toEqual([enEspera.id, siguiente.id]);
  });

  it("un evento en revisión no frena a los pendientes", () => {
    const revision = evento(1, { estado: "en_revision", proximoIntentoEn: AHORA + 10_000 });
    const pendiente = evento(2);
    expect(seleccionarLote([revision, pendiente], AHORA).map(({ id }) => id)).toEqual([pendiente.id]);
  });

  it("no pasa del máximo del lote", () => {
    const eventos = [1, 2, 3].map((indice) => evento(indice));
    expect(seleccionarLote(eventos, AHORA, { max: 2 })).toHaveLength(2);
  });
});

describe("proximoDespertar", () => {
  it("devuelve null sin pendientes", () => {
    expect(proximoDespertar([evento(1, { estado: "en_revision" })])).toBeNull();
  });

  it("usa el vencimiento de la cabeza de cada atención, no el de un evento bloqueado detrás de ella", () => {
    const cabeza = evento(1, { proximoIntentoEn: AHORA + 10_000, intentos: 1 });
    const bloqueado = evento(2, { proximoIntentoEn: AHORA });
    expect(proximoDespertar([cabeza, bloqueado])).toBe(AHORA + 10_000);
  });

  it("toma el mínimo entre atenciones", () => {
    const a = evento(1, { proximoIntentoEn: AHORA + 10_000 });
    const b = evento(2, { agregadoId: ATENCION_B, proximoIntentoEn: AHORA + 3_000 });
    expect(proximoDespertar([a, b])).toBe(AHORA + 3_000);
  });
});

describe("seleccionarLote con máximo no positivo", () => {
  it("devuelve un lote vacío", () => {
    expect(seleccionarLote([evento(1)], AHORA, { max: 0 })).toEqual([]);
  });
});
