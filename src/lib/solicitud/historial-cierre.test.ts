import { describe, expect, it } from "vitest";
import {
  reconstruirEstado,
  reconstruirHistorial,
  ordenarEventos,
  type CatalogosHistorial,
  type EventoHistorial,
} from "./historial";

const CATALOGOS: CatalogosHistorial = { recintos: new Map(), motivosRechazo: new Map() };
const MARCA = "2026-11-12T12:00:00.000Z";

const evento = (id: string, tipo: string, cambios: Partial<EventoHistorial> = {}): EventoHistorial => ({
  id,
  agregado: "atencion",
  tipo,
  estadoAnterior: null,
  estadoNuevo: null,
  datos: null,
  actorId: "actor",
  origen: "pwa",
  ocurridoEn: MARCA,
  recibidoEn: MARCA,
  ...cambios,
});

describe("historial del cierre (KIN-025, CU-10)", () => {
  it.each([
    ["control_signos", "Control de signos", "Registrado"],
    ["incidente", "Incidente en ruta", "Registrado"],
    ["entrega", "Entrega y receptor", "Registrada"],
    ["liberar_movil", "Liberación del móvil", "Móvil liberado"],
    ["cerrar_atencion", "Cierre de la atención", "Atención cerrada"],
  ])("traduce %s a lenguaje de interfaz", (tipo, hito, resultado) => {
    const [entrada] = reconstruirHistorial([evento("a", tipo, { estadoNuevo: "cerrada" })], CATALOGOS);
    expect(entrada).toMatchObject({ hito, resultado });
  });

  it("ordena hito, liberación del móvil y cierre aunque compartan ambas marcas y el id vaya al revés", () => {
    const eventos = [
      evento("a-cierre", "cerrar_atencion"),
      evento("b-liberar", "liberar_movil"),
      evento("c-hito", "hito_disponible"),
    ];
    expect(ordenarEventos(eventos).map(({ tipo }) => tipo)).toEqual([
      "hito_disponible",
      "liberar_movil",
      "cerrar_atencion",
    ]);
  });

  it("no da por cerrada una solicitud suspendida cuando solo cierra la atención (D-23, D-93)", () => {
    const eventos = [
      evento("s", "suspender", { agregado: "solicitud_traslado", estadoNuevo: "suspendida", origen: "web" }),
      evento("c", "cerrar_atencion", {
        estadoNuevo: "cerrada",
        ocurridoEn: "2026-11-12T13:00:00.000Z",
        recibidoEn: "2026-11-12T13:00:00.000Z",
      }),
    ];
    expect(reconstruirEstado(eventos)).toBe("suspendida");
  });

  it("sí da por cerrada la solicitud cuando llega el evento cerrar", () => {
    const eventos = [
      evento("c", "cerrar", { agregado: "solicitud_traslado", estadoNuevo: "cerrada", origen: "web" }),
    ];
    expect(reconstruirEstado(eventos)).toBe("cerrada");
  });
});

describe("estado reconstruido con eventos de la atención (D-93)", () => {
  it("no toma el estado de los hitos de regreso de una solicitud suspendida", () => {
    const eventos = [
      evento("s", "suspender", { agregado: "solicitud_traslado", estadoNuevo: "suspendida", origen: "web" }),
      evento("r", "hito_regreso", { estadoAnterior: "en_curso", estadoNuevo: "en_curso" }),
    ];
    expect(reconstruirEstado(eventos)).toBe("suspendida");
  });
});
