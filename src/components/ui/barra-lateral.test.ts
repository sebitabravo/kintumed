import { describe, expect, it } from "vitest";
import {
  ANCHO_BARRA_DEFECTO,
  ANCHO_BARRA_EXPANDIDA_MIN,
  ANCHO_BARRA_MAX,
  ANCHO_BARRA_MIN,
  PASO_TECLADO_BARRA,
  UMBRAL_BARRA_COMPACTA,
  UMBRAL_EXPANSION_BARRA,
  acotarAnchoBarra,
  ajustarAnchoAlSoltar,
  alternarAnchoBarra,
  calcularAnchoEnArrastre,
  esBarraCompacta,
  normalizarAnchoBarra,
  siguienteAnchoTeclado,
} from "./barra-lateral";

describe("barra-lateral (redimensionamiento y modo compacto)", () => {
  it("acota y redondea cualquier ancho al rango permitido [76, 360]", () => {
    expect(acotarAnchoBarra(NaN)).toBe(ANCHO_BARRA_DEFECTO);
    expect(acotarAnchoBarra(20)).toBe(ANCHO_BARRA_MIN);
    expect(acotarAnchoBarra(500)).toBe(ANCHO_BARRA_MAX);
    expect(acotarAnchoBarra(239.6)).toBe(240);
  });

  it("evita anchos intermedios que cortan el texto al normalizar y al soltar", () => {
    expect(normalizarAnchoBarra(NaN)).toBe(ANCHO_BARRA_DEFECTO);
    expect(normalizarAnchoBarra(120)).toBe(ANCHO_BARRA_MIN);
    expect(normalizarAnchoBarra(UMBRAL_BARRA_COMPACTA)).toBe(ANCHO_BARRA_MIN);
    expect(normalizarAnchoBarra(UMBRAL_BARRA_COMPACTA + 1)).toBe(ANCHO_BARRA_EXPANDIDA_MIN);
    expect(normalizarAnchoBarra(210)).toBe(ANCHO_BARRA_EXPANDIDA_MIN);
    expect(normalizarAnchoBarra(280)).toBe(280);
    expect(ajustarAnchoAlSoltar(180)).toBe(ANCHO_BARRA_MIN);
    expect(ajustarAnchoAlSoltar(215)).toBe(ANCHO_BARRA_EXPANDIDA_MIN);
  });

  it("identifica el modo compacto cuando el ancho es <= umbral de colapso", () => {
    expect(esBarraCompacta(ANCHO_BARRA_MIN)).toBe(true);
    expect(esBarraCompacta(UMBRAL_BARRA_COMPACTA)).toBe(true);
    expect(esBarraCompacta(UMBRAL_BARRA_COMPACTA + 1)).toBe(false);
    expect(esBarraCompacta(ANCHO_BARRA_DEFECTO)).toBe(false);
  });

  it("mantiene el mínimo legible durante arrastre y dispara colapso animado al cruzar el umbral", () => {
    expect(calcularAnchoEnArrastre(260, false, false)).toEqual({
      ancho: 260,
      compacta: false,
      animar: false,
    });
    expect(calcularAnchoEnArrastre(210, false, false)).toEqual({
      ancho: ANCHO_BARRA_EXPANDIDA_MIN,
      compacta: false,
      animar: false,
    });
    expect(calcularAnchoEnArrastre(UMBRAL_BARRA_COMPACTA, false, false)).toEqual({
      ancho: ANCHO_BARRA_MIN,
      compacta: true,
      animar: true,
    });
    // Sin parpadeo al retroceder unos píxeles tras colapsar en el mismo arrastre.
    expect(calcularAnchoEnArrastre(210, true, false)).toEqual({
      ancho: ANCHO_BARRA_MIN,
      compacta: true,
      animar: false,
    });
    expect(calcularAnchoEnArrastre(ANCHO_BARRA_EXPANDIDA_MIN, true, false)).toEqual({
      ancho: ANCHO_BARRA_EXPANDIDA_MIN,
      compacta: false,
      animar: true,
    });
    // Al iniciar el arrastre desde modo compacto, reabre al superar el umbral de expansión
    // y no oscila ni vuelve a colapsar mientras el puntero sigue avanzando entre 148 y 227 px.
    expect(calcularAnchoEnArrastre(UMBRAL_EXPANSION_BARRA - 1, true, true)).toEqual({
      ancho: ANCHO_BARRA_MIN,
      compacta: true,
      animar: false,
    });
    expect(calcularAnchoEnArrastre(UMBRAL_EXPANSION_BARRA, true, true)).toEqual({
      ancho: ANCHO_BARRA_EXPANDIDA_MIN,
      compacta: false,
      animar: true,
    });
    expect(calcularAnchoEnArrastre(UMBRAL_EXPANSION_BARRA + 1, false, true)).toEqual({
      ancho: ANCHO_BARRA_EXPANDIDA_MIN,
      compacta: false,
      animar: false,
    });
    expect(calcularAnchoEnArrastre(UMBRAL_BARRA_COMPACTA, false, true)).toEqual({
      ancho: ANCHO_BARRA_EXPANDIDA_MIN,
      compacta: false,
      animar: false,
    });
    expect(calcularAnchoEnArrastre(240, false, true)).toEqual({
      ancho: 240,
      compacta: false,
      animar: false,
    });
    // Si revierte hacia la izquierda con intención en el mismo arrastre, vuelve a colapsar sin parpadeo.
    expect(calcularAnchoEnArrastre(116, false, true)).toEqual({
      ancho: ANCHO_BARRA_MIN,
      compacta: true,
      animar: true,
    });
  });

  it("alterna entre ancho compacto y ancho por defecto", () => {
    expect(alternarAnchoBarra(ANCHO_BARRA_DEFECTO)).toBe(ANCHO_BARRA_MIN);
    expect(alternarAnchoBarra(ANCHO_BARRA_MIN)).toBe(ANCHO_BARRA_DEFECTO);
    expect(alternarAnchoBarra(UMBRAL_BARRA_COMPACTA)).toBe(ANCHO_BARRA_DEFECTO);
  });

  it("calcula el siguiente ancho con teclado saltando la zona de recorte", () => {
    expect(siguienteAnchoTeclado(260, "ArrowLeft")).toBe(260 - PASO_TECLADO_BARRA);
    expect(siguienteAnchoTeclado(236, "ArrowLeft")).toBe(ANCHO_BARRA_EXPANDIDA_MIN);
    expect(siguienteAnchoTeclado(ANCHO_BARRA_EXPANDIDA_MIN, "ArrowLeft")).toBe(ANCHO_BARRA_MIN);
    expect(siguienteAnchoTeclado(ANCHO_BARRA_MIN, "ArrowRight")).toBe(ANCHO_BARRA_EXPANDIDA_MIN);
    expect(siguienteAnchoTeclado(240, "ArrowRight")).toBe(240 + PASO_TECLADO_BARRA);
    expect(siguienteAnchoTeclado(240, "Home")).toBe(ANCHO_BARRA_MIN);
    expect(siguienteAnchoTeclado(240, "End")).toBe(ANCHO_BARRA_MAX);
    expect(siguienteAnchoTeclado(256, "Enter")).toBe(ANCHO_BARRA_MIN);
    expect(siguienteAnchoTeclado(76, " ")).toBe(ANCHO_BARRA_DEFECTO);
    expect(siguienteAnchoTeclado(240, "Tab")).toBeNull();
  });
});
