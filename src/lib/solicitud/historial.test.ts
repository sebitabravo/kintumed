import { describe, expect, it } from "vitest";
import {
  formatearFechaHora,
  ordenarEventos,
  puedeVerHistorial,
  reconstruirEstado,
  reconstruirHistorial,
  type EventoHistorial,
} from "./historial";

const evento = (extra: Partial<EventoHistorial> = {}): EventoHistorial => ({
  id: "00000000-0000-4000-8000-000000000001",
  agregado: "solicitud_traslado",
  tipo: "registrar",
  estadoAnterior: null,
  estadoNuevo: "registrada",
  datos: null,
  actorId: "00000000-0000-4000-8000-0000000000aa",
  origen: "web",
  ocurridoEn: "2026-10-20T12:00:00.000Z",
  recibidoEn: "2026-10-20T12:00:01.000Z",
  ...extra,
});

const CATALOGOS = {
  recintos: new Map([[30002, "Recinto demo"]]),
  motivosRechazo: new Map([[2, "Falta de móvil"]]),
  motivosSuspension: new Map([[9002, "Motivo sintético alfa"]]),
};

describe("puedeVerHistorial", () => {
  it("permite los cinco roles de consola y deniega a tripulación", () => {
    for (const rol of ["operadora", "gestor_cama", "jefatura", "admin", "auditor"] as const) {
      expect(puedeVerHistorial(rol)).toBe(true);
    }
    expect(puedeVerHistorial("tripulacion")).toBe(false);
  });
});

describe("ordenarEventos", () => {
  it("ordena por ocurrido_en y desempata por recibido_en", () => {
    const a = evento({
      id: "a",
      ocurridoEn: "2026-10-20T12:00:00.000Z",
      recibidoEn: "2026-10-20T12:00:03.000Z",
    });
    const b = evento({
      id: "b",
      ocurridoEn: "2026-10-20T12:00:00.000Z",
      recibidoEn: "2026-10-20T12:00:02.000Z",
    });
    const c = evento({
      id: "c",
      ocurridoEn: "2026-10-20T12:00:01.000Z",
      recibidoEn: "2026-10-20T11:59:59.000Z",
    });

    expect(ordenarEventos([a, b, c]).map((item) => item.id)).toEqual(["b", "a", "c"]);
  });

  it("desempata por id cuando ambas marcas coinciden", () => {
    const a = evento({ id: "b" });
    const b = evento({ id: "a" });

    expect(ordenarEventos([a, b]).map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("no muta la lista original", () => {
    const lista = [evento({ id: "b" }), evento({ id: "a" })];

    ordenarEventos(lista);

    expect(lista.map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("reconstruirHistorial", () => {
  it("traduce hito y resultado y muestra el id persistido del actor", () => {
    const [entrada] = reconstruirHistorial([evento()], CATALOGOS);

    expect(entrada).toMatchObject({
      hito: "Registro de la solicitud",
      resultado: "Registrada",
      actor: "00000000-0000-4000-8000-0000000000aa",
    });
  });

  it("distingue el hito de salida de la transición de la solicitud", () => {
    const entradas = reconstruirHistorial([
      evento({ id: "a", tipo: "hito_salida", agregado: "atencion" }),
      evento({ id: "b", tipo: "hito_salida" }),
    ], CATALOGOS);

    expect(entradas.map((entrada) => entrada.hito)).toEqual(["Salida del móvil", "Inicio del traslado"]);
  });

  it("usa el resultado del intento de cama y el recinto", () => {
    const [entrada] = reconstruirHistorial(
      [
        evento({
          tipo: "intento_cama",
          estadoNuevo: null,
          datos: { resultado: "aceptada", recinto_id: 30002 },
        }),
      ],
      CATALOGOS,
    );

    expect(entrada).toMatchObject({
      hito: "Intento de cama",
      resultado: "Aceptada",
      detalle: "Recinto: Recinto demo",
    });
  });

  it("traduce el motivo del rechazo y no muestra la observación", () => {
    const [entrada] = reconstruirHistorial(
      [
        evento({
          tipo: "rechazar",
          estadoNuevo: "rechazada",
          datos: { motivo_rechazo_id: 2, observacion: "texto libre" },
        }),
      ],
      CATALOGOS,
    );

    expect(entrada.detalle).toBe("Motivo: Falta de móvil");
    expect(entrada.detalle).not.toContain("texto libre");
  });

  it("resuelve el motivo de suspensión desde el catálogo cuando el evento guarda un ID numérico", () => {
    const entradas = reconstruirHistorial(
      [
        evento({
          id: "00000000-0000-4000-8000-000000000010",
          tipo: "suspender",
          estadoNuevo: "suspendida",
          datos: { motivo: "9002" },
        }),
        evento({
          id: "00000000-0000-4000-8000-000000000011",
          tipo: "suspender",
          estadoNuevo: "suspendida",
          datos: { motivo_suspension_id: 9002 },
        }),
        evento({
          id: "00000000-0000-4000-8000-000000000012",
          tipo: "suspender",
          estadoNuevo: "suspendida",
          datos: { motivo: "9999" },
        }),
        evento({
          id: "00000000-0000-4000-8000-000000000013",
          tipo: "suspender",
          estadoNuevo: "suspendida",
          datos: { motivo: "Motivo sintético beta" },
        }),
      ],
      CATALOGOS,
    );

    expect(entradas.map((item) => item.detalle)).toEqual([
      "Motivo: Motivo sintético alfa",
      "Motivo: Motivo sintético alfa",
      "Motivo: Motivo no disponible",
      "Motivo: Motivo sintético beta",
    ]);
  });

  it("muestra el id persistido del actor aunque el usuario ya no exista", () => {
    const [entrada] = reconstruirHistorial(
      [evento({ actorId: "00000000-0000-4000-8000-0000000000ff" })],
      CATALOGOS,
    );

    expect(entrada.actor).toBe("00000000-0000-4000-8000-0000000000ff");
  });

  it("muestra un guion cuando el id del actor está vacío", () => {
    const [entrada] = reconstruirHistorial([evento({ actorId: "" })], CATALOGOS);

    expect(entrada.actor).toBe("—");
  });

  it("muestra un guion cuando el id del actor es nulo", () => {
    const [entrada] = reconstruirHistorial([evento({ actorId: null })], CATALOGOS);

    expect(entrada.actor).toBe("—");
  });

  it("muestra la fecha de programación en formato local", () => {
    const [entrada] = reconstruirHistorial(
      [
        evento({
          tipo: "programar",
          estadoNuevo: "programada",
          datos: { programada_para: "2026-10-20T15:00:00.000Z" },
        }),
      ],
      CATALOGOS,
    );

    expect(entrada.detalle).toContain("Programada para");
    expect(entrada.detalle).toContain("20-10-2026");
  });

  it("rotula los hitos de atención sin inventar estados", () => {
    const [entrada] = reconstruirHistorial(
      [
        evento({
          agregado: "atencion",
          tipo: "hito_llegada",
          estadoAnterior: null,
          estadoNuevo: null,
        }),
      ],
      CATALOGOS,
    );

    expect(entrada).toMatchObject({
      hito: "Llegada al destino",
      resultado: "Hito registrado",
    });
  });

  it("rotula la suspensión que pide la tripulación sin mostrarla como cambio de estado", () => {
    const [entrada] = reconstruirHistorial(
      [evento({ tipo: "suspension_solicitada", estadoNuevo: null, datos: { tipoIncidenteId: 3 } })],
      CATALOGOS,
    );
    expect(entrada.hito).toBe("Suspensión solicitada por la tripulación");
  });

  it("no falla con un tipo desconocido", () => {
    const [entrada] = reconstruirHistorial(
      [evento({ tipo: "evento_nuevo" })],
      CATALOGOS,
    );

    expect(entrada.hito).toBe("Evento registrado");
    expect(entrada.resultado).toBe("Registrada");
  });
});

describe("reconstruirEstado", () => {
  it("toma el último estado nuevo en orden cronológico", () => {
    const eventos = [
      evento({
        id: "a",
        tipo: "evaluar",
        estadoNuevo: "en_gestion_cama",
        ocurridoEn: "2026-10-20T12:01:00.000Z",
      }),
      evento({
        id: "b",
        tipo: "programar",
        estadoNuevo: "programada",
        ocurridoEn: "2026-10-20T12:02:00.000Z",
      }),
    ];

    expect(reconstruirEstado(eventos)).toBe("programada");
  });

  it("devuelve null sin eventos de estado", () => {
    expect(reconstruirEstado([evento({ tipo: "intento_cama", estadoNuevo: null })])).toBeNull();
  });

  it("ignora un estado que no pertenece a la máquina", () => {
    expect(reconstruirEstado([evento({ estadoNuevo: "inventado" })])).toBeNull();
  });
});

describe("formatearFechaHora", () => {
  it("usa la zona de Chile y no inventa una fecha para un valor inválido", () => {
    expect(formatearFechaHora("2026-10-20T15:00:00.000Z")).toContain("20-10-2026");
    expect(formatearFechaHora("no-es-fecha")).toBe("Fecha no disponible");
  });
});
