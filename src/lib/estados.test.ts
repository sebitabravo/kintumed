import { describe, expect, it } from "vitest";
import { REQUEST_STATES, type RequestState } from "@/db/enums";
import {
  ACCIONES_SOLICITUD,
  accionesPermitidas,
  transicionar,
  type AccionSolicitud,
  type ContextoTransicion,
} from "./estados";

const transicionesEsperadas: {
  estadoActual: RequestState | null;
  accion: AccionSolicitud;
  contexto?: ContextoTransicion;
  estadoNuevo: RequestState;
}[] = [
  { estadoActual: null, accion: "registrar", estadoNuevo: "registrada" },
  {
    estadoActual: "registrada",
    accion: "evaluar",
    contexto: { claveRequiereCama: true },
    estadoNuevo: "en_gestion_cama",
  },
  {
    estadoActual: "registrada",
    accion: "programar",
    contexto: { claveRequiereCama: false },
    estadoNuevo: "programada",
  },
  {
    estadoActual: "registrada",
    accion: "rechazar",
    contexto: { motivo: "motivo-catalogo" },
    estadoNuevo: "rechazada",
  },
  {
    estadoActual: "en_gestion_cama",
    accion: "cama_confirmada",
    contexto: { camaAceptada: true },
    estadoNuevo: "programada",
  },
  {
    estadoActual: "en_gestion_cama",
    accion: "suspender",
    contexto: { motivo: "motivo-catalogo" },
    estadoNuevo: "suspendida",
  },
  { estadoActual: "programada", accion: "asignar_movil", estadoNuevo: "despachada" },
  {
    estadoActual: "programada",
    accion: "suspender",
    contexto: { motivo: "motivo-catalogo" },
    estadoNuevo: "suspendida",
  },
  { estadoActual: "despachada", accion: "hito_salida", estadoNuevo: "en_curso" },
  {
    estadoActual: "despachada",
    accion: "suspender",
    contexto: { motivo: "motivo-catalogo" },
    estadoNuevo: "suspendida",
  },
  { estadoActual: "en_curso", accion: "registrar_entrega", estadoNuevo: "entregada" },
  {
    estadoActual: "en_curso",
    accion: "suspender",
    contexto: { motivo: "motivo-catalogo" },
    estadoNuevo: "suspendida",
  },
  {
    estadoActual: "entregada",
    accion: "cerrar",
    contexto: { completa: true },
    estadoNuevo: "cerrada",
  },
  {
    estadoActual: "suspendida",
    accion: "reprogramar",
    contexto: { solicitudOrigenId: "solicitud-original" },
    estadoNuevo: "registrada",
  },
];

describe("transicionar", () => {
  it("requiere una cama aceptada para confirmar cama", () => {
    expect(transicionar("en_gestion_cama", "cama_confirmada")).toEqual({
      ok: false,
      razon: "guard_failed",
    });
    expect(transicionar("en_gestion_cama", "cama_confirmada", { camaAceptada: false })).toEqual({
      ok: false,
      razon: "guard_failed",
    });
    expect(transicionar("en_gestion_cama", "cama_confirmada", { camaAceptada: true })).toEqual({
      ok: true,
      estadoNuevo: "programada",
    });
  });

  it.each(transicionesEsperadas)("aplica $accion desde $estadoActual", ({
    estadoActual,
    accion,
    contexto,
    estadoNuevo,
  }) => {
    expect(transicionar(estadoActual, accion, contexto)).toEqual({ ok: true, estadoNuevo });
  });

  it.each([
    { estadoActual: "registrada", accion: "evaluar", contexto: { claveRequiereCama: false } },
    { estadoActual: "registrada", accion: "evaluar", contexto: {} },
    { estadoActual: "registrada", accion: "programar", contexto: { claveRequiereCama: true } },
    { estadoActual: "registrada", accion: "programar", contexto: {} },
    { estadoActual: "registrada", accion: "rechazar", contexto: { motivo: "" } },
    { estadoActual: "en_gestion_cama", accion: "suspender", contexto: { motivo: "" } },
    { estadoActual: "programada", accion: "suspender", contexto: { motivo: "" } },
    { estadoActual: "despachada", accion: "suspender", contexto: { motivo: "" } },
    { estadoActual: "en_curso", accion: "suspender", contexto: { motivo: "" } },
    { estadoActual: "entregada", accion: "cerrar", contexto: { completa: false } },
    { estadoActual: "suspendida", accion: "reprogramar", contexto: { solicitudOrigenId: "" } },
  ] as const)("rechaza $accion si su guarda falla", ({ estadoActual, accion, contexto }) => {
    expect(transicionar(estadoActual, accion, contexto)).toEqual({
      ok: false,
      razon: "guard_failed",
    });
  });

  it("rechaza todos los pares no enumerados en la tabla", () => {
    const paresListados = new Set(
      transicionesEsperadas.map(({ estadoActual, accion }) => `${estadoActual ?? "null"}:${accion}`),
    );

    for (const estadoActual of [null, ...REQUEST_STATES]) {
      for (const accion of ACCIONES_SOLICITUD) {
        const par = `${estadoActual ?? "null"}:${accion}`;
        if (paresListados.has(par)) continue;

        expect(transicionar(estadoActual, accion)).toEqual({
          ok: false,
          razon: "unlisted_transition",
        });
      }
    }
  });
});

describe("accionesPermitidas", () => {
  it.each([
    [null, ["registrar"]],
    ["registrada", ["evaluar", "programar", "rechazar"]],
    ["en_gestion_cama", ["cama_confirmada", "suspender"]],
    ["programada", ["asignar_movil", "suspender"]],
    ["despachada", ["hito_salida", "suspender"]],
    ["en_curso", ["registrar_entrega", "suspender"]],
    ["entregada", ["cerrar"]],
    ["cerrada", []],
    ["rechazada", []],
    ["suspendida", ["reprogramar"]],
  ] as const)("lista las acciones salientes desde %s", (estado, acciones) => {
    expect(accionesPermitidas(estado)).toEqual(acciones);
  });
});
