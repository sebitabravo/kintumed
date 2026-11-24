import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SuspensionSolicitud from "./SuspensionSolicitud";
import {
  puedeSuspenderSolicitud, prepararSuspension, mensajeErrorSuspension,
} from "@/lib/solicitud/suspension-presentacion";

const entorno = vi.hoisted(() => ({
  forzados: {} as Record<number, unknown>,
  indice: 0,
  definido: {} as Record<number, unknown[]>,
}));

// Orden de los useState: motivo, observacion, enviando, error, errorObservacion.
vi.mock("preact/hooks", () => ({
  useState: (valor: unknown) => {
    const posicion = entorno.indice++;
    const fijar = (nuevo: unknown) => {
      (entorno.definido[posicion] ??= []).push(nuevo);
    };
    return [posicion in entorno.forzados ? entorno.forzados[posicion] : valor, fijar];
  },
}));

const ID = "00000000-0021-4000-8000-000000000101";
type Nodo = { type?: string; props?: Record<string, unknown> };
function buscar(nodo: unknown, predicate: (elemento: Nodo) => boolean): Nodo[] {
  if (Array.isArray(nodo)) return nodo.flatMap((item) => buscar(item, predicate));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  return [...(predicate(elemento) ? [elemento] : []), ...buscar(elemento.props?.children, predicate)];
}

beforeEach(() => {
  entorno.forzados = {};
  entorno.indice = 0;
  entorno.definido = {};
});
afterEach(() => vi.unstubAllGlobals());

it("muestra el motivo y deshabilita la acción con una razón textual", () => {
  const vista = SuspensionSolicitud({ solicitudId: ID, motivos: [{ id: 9005, nombre: "móvil" }] });
  const select = buscar(vista, ({ type }) => type === "select")[0];
  const boton = buscar(vista, ({ type }) => type === "button")[0];
  expect(select.props).toMatchObject({ required: true, id: "suspension-motivo" });
  expect(boton.props).toMatchObject({ disabled: true, "aria-describedby": "suspension-motivo-ayuda" });
  expect(buscar(vista, ({ props }) => props?.id === "suspension-motivo-ayuda")).toHaveLength(1);
  expect(String(boton.props?.class)).toContain("min-h-11");
});

it("prepara datos normalizados y bloquea PII antes de enviar", () => {
  expect(prepararSuspension(ID, 9005, "  Cambio de móvil  ")).toEqual({
    ok: true, datos: { solicitudId: ID, motivoSuspensionId: 9005, observacion: "Cambio de móvil" },
  });
  expect(prepararSuspension(ID, undefined, "")).toMatchObject({ ok: false });
  expect(prepararSuspension(ID, 9005, "nombre Persona")).toMatchObject({ ok: false, codigo: "posible_pii" });
  expect(prepararSuspension(ID, 9005, "a".repeat(301))).toMatchObject({ ok: false });
});

it("ofrece suspensión solo en los cuatro estados de la máquina", () => {
  for (const estado of ["en_gestion_cama", "programada", "despachada", "en_curso"] as const) {
    expect(puedeSuspenderSolicitud(estado)).toBe(true);
  }
  for (const estado of ["registrada", "suspendida", "cerrada", "rechazada"] as const) {
    expect(puedeSuspenderSolicitud(estado)).toBe(false);
  }
});

it("explica la guarda de cupo y no revela errores desconocidos", () => {
  expect(mensajeErrorSuspension("sin_intentos")).toContain("intento");
  expect(mensajeErrorSuspension("detalle interno")).toContain("Intente nuevamente");
});

// Cuerpos de error inesperados del backend: la isla debe tolerarlos sin romper y caer en el mensaje interno.
const CUERPOS_MALOS = ["{}", "null", "<html></html>", '{"error":5}'];

it.each(CUERPOS_MALOS)("cae en el error interno ante el cuerpo de error %s", async (cuerpo) => {
  entorno.forzados = { 0: 9005 };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(cuerpo, { status: 500 })));
  const vista = SuspensionSolicitud({ solicitudId: ID, motivos: [{ id: 9005, nombre: "móvil" }] });
  const formulario = buscar(vista, ({ type }) => type === "form")[0]!;
  await (formulario.props!.onSubmit as (evento: Event) => Promise<void>)({
    preventDefault: () => undefined,
  } as Event);
  expect(entorno.definido[3]?.at(-1)).toBe("No se pudo actualizar la solicitud. Intente nuevamente.");
});

it("mantiene el mensaje del código de error conocido del backend", async () => {
  entorno.forzados = { 0: 9005 };
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response('{"error":"estado_invalido"}', { status: 500 })),
  );
  const vista = SuspensionSolicitud({ solicitudId: ID, motivos: [{ id: 9005, nombre: "móvil" }] });
  const formulario = buscar(vista, ({ type }) => type === "form")[0]!;
  await (formulario.props!.onSubmit as (evento: Event) => Promise<void>)({
    preventDefault: () => undefined,
  } as Event);
  expect(entorno.definido[3]?.at(-1)).toBe("La solicitud ya no permite esta acción. Recargue la página.");
});
