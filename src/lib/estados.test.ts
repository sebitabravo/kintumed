import { describe, expect, it } from "vitest";
import { REQUEST_STATES, type RequestState } from "@/db/enums";
import {
  ACCIONES_SOLICITUD,
  accionesPermitidas,
  transicionar,
  transicionarHito,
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

const hitos = [
  { codigo: "despacho", orden: 1 },
  { codigo: "salida", orden: 2 },
  { codigo: "recepcion", orden: 3 },
  { codigo: "transporte", orden: 4 },
  { codigo: "llegada", orden: 5 },
  { codigo: "entrega", orden: 6 },
  { codigo: "regreso", orden: 7 },
  { codigo: "en_base", orden: 8 },
  { codigo: "disponible", orden: 9 },
];

describe("transicionarHito", () => {
  it.each(hitos)("accepts the next catalog milestone $codigo", (hito) => {
    const state = hito.orden <= 2 ? "despachada" : hito.orden <= 6 ? "en_curso" : "entregada";
    expect(transicionarHito(state, hitos.slice(0, hito.orden - 1), hito)).toEqual({
      ok: true,
      estadoNuevo: hito.codigo === "salida" ? "en_curso" : hito.codigo === "entrega" ? "entregada" : state,
      accionSolicitud: hito.codigo === "salida" ? "hito_salida"
        : hito.codigo === "entrega" ? "registrar_entrega" : null,
    });
  });

  it("CP-06 rejects entrega before llegada", () => {
    expect(transicionarHito("en_curso", hitos.slice(0, 4), hitos[5])).toEqual({
      ok: false, razon: "hito_fuera_de_orden",
    });
  });

  it("rejects a skipped milestone", () => {
    expect(transicionarHito("despachada", [hitos[0]], hitos[2])).toEqual({
      ok: false, razon: "hito_fuera_de_orden",
    });
  });

  it.each(hitos)("rejects a repeated $codigo including despacho", (hito) => {
    expect(transicionarHito("entregada", hitos, hito)).toEqual({ ok: false, razon: "hito_duplicado" });
  });

  it.each(hitos)("closed attention takes precedence over duplicate and order for $codigo", (hito) => {
    expect(transicionarHito("cerrada", hitos, hito)).toEqual({ ok: false, razon: "estado_invalido" });
    expect(transicionarHito("cerrada", [], hito)).toEqual({ ok: false, razon: "estado_invalido" });
  });

  it("uses the maximum catalog order, not array position or a hardcoded sequence", () => {
    const recorded = [{ codigo: "llegada", orden: 20 }, { codigo: "salida", orden: 18 }];
    const proposed = { codigo: "recepcion", orden: 21 };
    expect(transicionarHito("en_curso", recorded, proposed)).toEqual({
      ok: true, estadoNuevo: "en_curso", accionSolicitud: null,
    });
    expect(recorded).toEqual([{ codigo: "llegada", orden: 20 }, { codigo: "salida", orden: 18 }]);
  });

  it("does not apply salida or entrega effects from other open states", () => {
    expect(transicionarHito("entregada", hitos.slice(0, 1), hitos[1])).toEqual({
      ok: true, estadoNuevo: "entregada", accionSolicitud: null,
    });
    expect(transicionarHito("despachada", hitos.slice(0, 5), hitos[5])).toEqual({
      ok: true, estadoNuevo: "despachada", accionSolicitud: null,
    });
  });

  it("allows only the ordered return milestones for a suspended request", () => {
    const anteriores = hitos.slice(0, 5);
    const regreso = hitos[6];
    const enBase = hitos[7];
    const disponible = hitos[8];

    expect(transicionarHito("en_curso", anteriores, regreso, true)).toEqual({
      ok: true, estadoNuevo: "en_curso", accionSolicitud: null,
    });
    expect(transicionarHito("en_curso", [...anteriores, regreso], enBase, true)).toEqual({
      ok: true, estadoNuevo: "en_curso", accionSolicitud: null,
    });
    expect(transicionarHito("en_curso", [...anteriores, regreso, enBase], disponible, true)).toEqual({
      ok: true, estadoNuevo: "en_curso", accionSolicitud: null,
    });
    expect(transicionarHito("en_curso", anteriores, enBase, true)).toEqual({
      ok: false, razon: "hito_fuera_de_orden",
    });
    expect(transicionarHito("en_curso", [...anteriores, regreso], regreso, true)).toEqual({
      ok: false, razon: "hito_duplicado",
    });
    expect(transicionarHito("en_curso", [...anteriores, enBase], regreso, true)).toEqual({
      ok: false, razon: "hito_fuera_de_orden",
    });
    expect(transicionarHito("en_curso", [...anteriores, enBase], disponible, true)).toEqual({
      ok: false, razon: "hito_fuera_de_orden",
    });
    expect(transicionarHito("despachada", [hitos[0]], hitos[1], true)).toEqual({
      ok: false, razon: "estado_invalido",
    });
    expect(transicionarHito("en_curso", anteriores, hitos[5], true)).toEqual({
      ok: false, razon: "estado_invalido",
    });
    expect(transicionarHito("entregada", hitos.slice(0, 6), regreso, true)).toEqual({
      ok: false, razon: "estado_invalido",
    });
  });

  it("keeps strict ordering for non-suspended requests", () => {
    expect(transicionarHito("en_curso", hitos.slice(0, 5), hitos[6])).toEqual({
      ok: false, razon: "hito_fuera_de_orden",
    });
  });
});
