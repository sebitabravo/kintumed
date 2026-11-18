import { describe, expect, it } from "vitest";
import {
  ANCHO_BARRA_DEFECTO,
  ANCHO_BARRA_MAX,
  ANCHO_BARRA_MIN,
  PASO_TECLADO_BARRA,
  acotarAnchoBarra,
  ajustarAnchoAlSoltar,
  alternarAnchoBarra,
  esBarraCompacta,
  siguienteAnchoTeclado,
} from "./barra-lateral";

describe("barra-lateral (redimensionamiento y modo compacto)", () => {
  it("acota y redondea cualquier ancho al rango permitido [76, 360]", () => {
    expect(acotarAnchoBarra(NaN)).toBe(ANCHO_BARRA_DEFECTO);
    expect(acotarAnchoBarra(20)).toBe(ANCHO_BARRA_MIN);
    expect(acotarAnchoBarra(500)).toBe(ANCHO_BARRA_MAX);
    expect(acotarAnchoBarra(199.6)).toBe(200);
  });

  it("identifica el modo compacto cuando el ancho es <= 156 px", () => {
    expect(esBarraCompacta(76)).toBe(true);
    expect(esBarraCompacta(156)).toBe(true);
    expect(esBarraCompacta(157)).toBe(false);
    expect(esBarraCompacta(256)).toBe(false);
  });

  it("ajusta al soltar en la zona de transición entre compacto (<= 128) y expandido", () => {
    expect(ajustarAnchoAlSoltar(100)).toBe(ANCHO_BARRA_MIN);
    expect(ajustarAnchoAlSoltar(128)).toBe(ANCHO_BARRA_MIN);
    expect(ajustarAnchoAlSoltar(129)).toBe(157);
    expect(ajustarAnchoAlSoltar(220)).toBe(220);
  });

  it("alterna entre ancho compacto y ancho por defecto", () => {
    expect(alternarAnchoBarra(256)).toBe(ANCHO_BARRA_MIN);
    expect(alternarAnchoBarra(76)).toBe(ANCHO_BARRA_DEFECTO);
    expect(alternarAnchoBarra(156)).toBe(ANCHO_BARRA_DEFECTO);
  });

  it("calcula el siguiente ancho con teclado para flechas, Home, End, Enter y Espacio", () => {
    expect(siguienteAnchoTeclado(200, "ArrowLeft")).toBe(200 - PASO_TECLADO_BARRA);
    expect(siguienteAnchoTeclado(200, "ArrowRight")).toBe(200 + PASO_TECLADO_BARRA);
    expect(siguienteAnchoTeclado(200, "Home")).toBe(ANCHO_BARRA_MIN);
    expect(siguienteAnchoTeclado(200, "End")).toBe(ANCHO_BARRA_MAX);
    expect(siguienteAnchoTeclado(256, "Enter")).toBe(ANCHO_BARRA_MIN);
    expect(siguienteAnchoTeclado(76, " ")).toBe(ANCHO_BARRA_DEFECTO);
    expect(siguienteAnchoTeclado(200, "Tab")).toBeNull();
  });
});
