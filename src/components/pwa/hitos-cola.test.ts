import { describe, expect, it } from "vitest";
import { MILESTONE_TYPES } from "@/db/enums";
import type { Fat } from "@/lib/supabase/fat";
import {
  aplicarHitosEnCola,
  incorporarHitosDeCola,
  reconciliarHitosConCola,
  type EventoColaHito,
} from "./hitos-cola";

const ATENCION = "00000000-0000-4000-8000-000000000201";

const fatConRegistrados = (hasta: number, cambios: Partial<Fat> = {}): Fat => ({
  id: ATENCION,
  numero: 7072,
  estado: "despachada",
  solicitudEstado: "despachada",
  motivoSuspension: null,
  pacienteCodigo: "PAC-0001",
  origen: "Origen sintético",
  destino: "Destino sintético",
  programadaPara: null,
  tipoMovil: "Básico",
  hitos: MILESTONE_TYPES.map((codigo, indice) => ({
    id: codigo,
    codigo,
    orden: indice + 1,
    registrado: indice < hasta ? { id: `h-${codigo}`, ocurridoEn: "2026-10-26T13:00:00.000Z" } : null,
  })),
  documentos: [],
  preparaciones: [],
  requerimientos: [],
  ...cambios,
});

const evento = (codigo: string, creadoEn: number, cambios: Partial<EventoColaHito> = {}): EventoColaHito => ({
  id: `e-${codigo}`,
  agregadoId: ATENCION,
  tipo: `hito_${codigo}`,
  estado: "pendiente",
  ocurridoEn: "2026-10-26T14:00:00.000Z",
  creadoEn,
  ...cambios,
});

describe("aplicarHitosEnCola (KIN-025, RF-38, CU-17)", () => {
  it("devuelve la misma FAT sin hitos en cola", () => {
    const fat = fatConRegistrados(1);
    expect(aplicarHitosEnCola(fat, [])).toBe(fat);
  });

  it("marca como pendientes los hitos encolados y avanza el estado como el servidor", () => {
    const fat = fatConRegistrados(1);
    const resultado = aplicarHitosEnCola(fat, [evento("salida", 1)]);
    expect(resultado.estado).toBe("en_curso");
    expect(resultado.hitos[1]?.registrado).toEqual({
      id: "e-salida",
      ocurridoEn: "2026-10-26T14:00:00.000Z",
      pendiente: true,
    });
  });

  it("respeta el orden de encolado aunque la lista llegue desordenada", () => {
    const fat = fatConRegistrados(1);
    const resultado = aplicarHitosEnCola(fat, [evento("recepcion", 2), evento("salida", 1)]);
    expect(resultado.hitos.slice(1, 3).every((hito) => hito.registrado?.pendiente)).toBe(true);
  });

  it("ignora un hito que la máquina no admite, como uno fuera de orden", () => {
    const fat = fatConRegistrados(1);
    const resultado = aplicarHitosEnCola(fat, [evento("transporte", 1)]);
    expect(resultado.hitos[3]?.registrado).toBeNull();
    expect(resultado.estado).toBe("despachada");
  });

  it("ignora eventos de otra atención, en revisión o que no son hitos", () => {
    const fat = fatConRegistrados(1);
    const resultado = aplicarHitosEnCola(fat, [
      evento("salida", 1, { agregadoId: "otra" }),
      evento("salida", 2, { estado: "en_revision" }),
      evento("salida", 3, { tipo: "control_signos" }),
    ]);
    expect(resultado).toBe(fat);
  });

  it("lleva la atención a entregada con el hito de entrega en cola", () => {
    const fat = fatConRegistrados(5, { estado: "en_curso", solicitudEstado: "en_curso" });
    expect(aplicarHitosEnCola(fat, [evento("entrega", 1)]).estado).toBe("entregada");
  });

  it("en una solicitud suspendida solo admite la secuencia de regreso", () => {
    const fat = fatConRegistrados(2, { solicitudEstado: "suspendida" });
    const resultado = aplicarHitosEnCola(fat, [evento("regreso", 1), evento("en_base", 2)]);
    expect(resultado.hitos[6]?.registrado?.pendiente).toBe(true);
    expect(resultado.hitos[7]?.registrado?.pendiente).toBe(true);
    expect(resultado.estado).toBe("despachada");
  });
});

describe("reconciliarHitosConCola (RF-38, CU-17)", () => {
  const conPendiente = (): Fat => {
    const fat = fatConRegistrados(1);
    fat.hitos[1]!.registrado = { id: "e-salida", ocurridoEn: "2026-10-26T14:00:00.000Z", pendiente: true };
    return fat;
  };

  it("deja igual la FAT si el hito sigue pendiente en la cola", () => {
    const fat = conPendiente();
    const resultado = reconciliarHitosConCola(fat, [evento("salida", 1)]);
    expect(resultado.fat).toBe(fat);
    expect(resultado.rechazados).toEqual([]);
  });

  it("quita el «pendiente» de un hito que ya salió de la cola porque el servidor lo aceptó", () => {
    const resultado = reconciliarHitosConCola(conPendiente(), []);
    expect(resultado.fat.hitos[1]?.registrado).toEqual({ id: "e-salida", ocurridoEn: "2026-10-26T14:00:00.000Z" });
    expect(resultado.rechazados).toEqual([]);
  });

  it("vuelve a dejar sin registrar un hito que pasó a revisión y lo informa", () => {
    const resultado = reconciliarHitosConCola(conPendiente(), [evento("salida", 1, { estado: "en_revision" })]);
    expect(resultado.fat.hitos[1]?.registrado).toBeNull();
    expect(resultado.rechazados).toEqual(["salida"]);
  });

  it("no toca los hitos registrados por el servidor ni los eventos de otra atención", () => {
    const fat = conPendiente();
    const resultado = reconciliarHitosConCola(fat, [evento("salida", 1, { agregadoId: "otra", estado: "en_revision" })]);
    expect(resultado.fat.hitos[0]?.registrado?.pendiente).toBeUndefined();
    expect(resultado.fat.hitos[1]?.registrado?.pendiente).toBeUndefined();
  });
});

describe("reconciliarHitosConCola: hito ya persistido (issue 156)", () => {
  it("no borra ni reactiva un hito en revisión que el servidor ya tiene", () => {
    const fat = fatConRegistrados(1);
    fat.hitos[1]!.registrado = { id: "e-salida", ocurridoEn: "2026-10-26T14:00:00.000Z", pendiente: true };
    const resultado = reconciliarHitosConCola(
      fat,
      [evento("salida", 1, { estado: "en_revision" })],
      new Set(["salida"]),
    );
    expect(resultado.fat.hitos[1]?.registrado).toEqual({
      id: "e-salida",
      ocurridoEn: "2026-10-26T14:00:00.000Z",
    });
    expect(resultado.rechazados).toEqual([]);
  });
});

describe("incorporarHitosDeCola (issue 156)", () => {
  it("suma un hito de entrega encolado por otra isla y habilita el siguiente", () => {
    const fat = fatConRegistrados(5, { estado: "en_curso", solicitudEstado: "en_curso" });
    const resultado = incorporarHitosDeCola(fat, [evento("entrega", 1)]);
    expect(resultado.fat.estado).toBe("entregada");
    expect(resultado.fat.hitos[5]?.registrado?.pendiente).toBe(true);
    expect(resultado.rechazados).toEqual([]);
  });

  it("adopta el estado del servidor si la revisión no dejó hitos pendientes", () => {
    const fat = fatConRegistrados(1, { estado: "en_curso" });
    fat.hitos[1]!.registrado = { id: "e-salida", ocurridoEn: "2026-10-26T14:00:00.000Z", pendiente: true };
    const resultado = incorporarHitosDeCola(fat, [evento("salida", 1, { estado: "en_revision" })], {
      estado: "despachada",
      faltantes: ["hito_salida"],
    });
    expect(resultado.fat.hitos[1]?.registrado).toBeNull();
    expect(resultado.fat.estado).toBe("despachada");
    expect(resultado.rechazados).toEqual(["salida"]);
  });

  it("conserva el hito persistido y no lo cuenta como rechazado", () => {
    const fat = fatConRegistrados(1, { estado: "en_curso" });
    fat.hitos[1]!.registrado = { id: "e-salida", ocurridoEn: "2026-10-26T14:00:00.000Z", pendiente: true };
    const resultado = incorporarHitosDeCola(fat, [evento("salida", 1, { estado: "en_revision" })], {
      estado: "en_curso",
      faltantes: ["hito_recepcion"],
    });
    expect(resultado.fat.hitos[1]?.registrado).toEqual({
      id: "e-salida",
      ocurridoEn: "2026-10-26T14:00:00.000Z",
    });
    expect(resultado.rechazados).toEqual([]);
    expect(resultado.fat.estado).toBe("en_curso");
  });
});

describe("reconciliarHitosConCola: emparejado por id del evento", () => {
  it("un evento viejo en revisión del mismo hito no tapa al nuevo pendiente", () => {
    const fat = fatConRegistrados(1);
    fat.hitos[1]!.registrado = { id: "nuevo", ocurridoEn: "2026-10-26T14:00:00.000Z", pendiente: true };
    const resultado = reconciliarHitosConCola(fat, [
      evento("salida", 1, { id: "viejo", estado: "en_revision" }),
      evento("salida", 2, { id: "nuevo" }),
    ]);
    expect(resultado.fat).toBe(fat);
    expect(resultado.rechazados).toEqual([]);
  });
});
