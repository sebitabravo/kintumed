import { expect, it } from "vitest";
import { mensajeErrorRespuesta as mensajeSuspension } from "./SuspenderPorCupo";
import { mensajeErrorRespuesta as mensajeIntento } from "./FormularioIntentoCama";
import { MENSAJES_ERROR_CAMA } from "@/lib/cama/presentacion";

const RESPUESTA_INTERNA = MENSAJES_ERROR_CAMA.error_interno;

// Cada componente consume solo `error` del cuerpo JSON de la API de cama: la forma se valida con
// Zod y cualquier cuerpo que no la cumpla cae en el mismo mensaje del error interno (cuerpos
// `{}`, `null`, HTML y códigos de tipo incorrecto).
it.each([
  ["SuspenderPorCupo", mensajeSuspension],
  ["FormularioIntentoCama", mensajeIntento],
])("%s: traduce el código de error del cuerpo a su mensaje", (_nombre, mensajeDe) => {
  expect(mensajeDe({ error: "sesion_requerida" })).toBe(MENSAJES_ERROR_CAMA.sesion_requerida);
});

it.each([
  ["SuspenderPorCupo", mensajeSuspension],
  ["FormularioIntentoCama", mensajeIntento],
])("%s: cuerpo {} cae en el mensaje del error interno", (_nombre, mensajeDe) => {
  expect(mensajeDe({})).toBe(RESPUESTA_INTERNA);
});

it.each([
  ["SuspenderPorCupo", mensajeSuspension],
  ["FormularioIntentoCama", mensajeIntento],
])("%s: JSON no parseable (null) cae en el mensaje del error interno", (_nombre, mensajeDe) => {
  expect(mensajeDe(null)).toBe(RESPUESTA_INTERNA);
});

it.each([
  ["SuspenderPorCupo", mensajeSuspension],
  ["FormularioIntentoCama", mensajeIntento],
])("%s: cuerpo con HTML de error cae en el mensaje del error interno", (_nombre, mensajeDe) => {
  expect(mensajeDe("<html>Internal Server Error</html>")).toBe(RESPUESTA_INTERNA);
});

it.each([
  ["SuspenderPorCupo", mensajeSuspension],
  ["FormularioIntentoCama", mensajeIntento],
])("%s: `error` de tipo incorrecto no se usa como código", (_nombre, mensajeDe) => {
  expect(mensajeDe({ error: 5 })).toBe(RESPUESTA_INTERNA);
  expect(mensajeDe({ error: null })).toBe(RESPUESTA_INTERNA);
  expect(mensajeDe({ error: ["datos_invalidos"] })).toBe(RESPUESTA_INTERNA);
});

it.each([
  ["SuspenderPorCupo", mensajeSuspension],
  ["FormularioIntentoCama", mensajeIntento],
])("%s: código desconocido y campos extra no rompen el mensaje", (_nombre, mensajeDe) => {
  expect(mensajeDe({ error: "detalle_interno" })).toBe(RESPUESTA_INTERNA);
  expect(mensajeDe({ error: "sesion_requerida", detalle: "x" })).toBe(MENSAJES_ERROR_CAMA.sesion_requerida);
});

it.each([
  ["SuspenderPorCupo", mensajeSuspension],
  ["FormularioIntentoCama", mensajeIntento],
])("%s: cuerpos que no son objetos caen en el mensaje del error interno", (_nombre, mensajeDe) => {
  expect(mensajeDe(5)).toBe(RESPUESTA_INTERNA);
  expect(mensajeDe([1, 2])).toBe(RESPUESTA_INTERNA);
  expect(mensajeDe("ok")).toBe(RESPUESTA_INTERNA);
});
