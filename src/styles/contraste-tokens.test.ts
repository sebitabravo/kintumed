import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Guarda automática WCAG 2.1 sobre los tokens de color de DESIGN.md / src/styles/global.css.
// Evita regresiones de contraste en CI sin depender del navegador (≥ 4,5:1 texto, ≥ 3,0:1 bordes/foco).

const css = readFileSync(new URL("./global.css", import.meta.url), "utf8");
const bloqueTema = css.match(/@theme\s*\{([\s\S]*?)\}/)?.[1] ?? "";
const tokens = new Map<string, string>();
for (const match of bloqueTema.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
  tokens.set(match[1]!, match[2]!.toLowerCase());
}

function luminanciaRelativa(hex: string): number {
  const canal = (offset: number): number => {
    const srgb = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
}

function razonContraste(nombreA: string, nombreB: string): number {
  const hexA = tokens.get(nombreA);
  const hexB = tokens.get(nombreB);
  if (!hexA || !hexB) throw new Error(`Token de color ausente: ${nombreA} o ${nombreB}`);
  const l1 = luminanciaRelativa(hexA);
  const l2 = luminanciaRelativa(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe("contraste WCAG 2.1 de tokens en src/styles/global.css", () => {
  it("cumple AA (≥ 4,5:1) en todos los pares de texto sobre superficie", () => {
    const paresTexto: ReadonlyArray<readonly [string, string]> = [
      ["ink", "canvas"],
      ["ink", "washi"],
      ["ink", "surface-soft"],
      ["ink", "brand-soft"],
      ["ink", "pending-background"],
      ["ink", "active-background"],
      ["ink", "finished-background"],
      ["ink", "alert-background"],
      ["ink", "fuji-background"],
      ["body", "canvas"],
      ["body", "washi"],
      ["body", "surface-soft"],
      ["muted", "canvas"],
      ["muted", "washi"],
      ["muted", "surface-soft"],
      ["brand", "canvas"],
      ["brand", "washi"],
      ["brand-strong", "brand-soft"],
      ["canvas", "brand"],
      ["canvas", "brand-strong"],
      ["navy-text", "navy"],
      ["navy-muted", "navy"],
      ["pending-accent", "pending-background"],
      ["finished-accent", "finished-background"],
      ["alert-accent", "alert-background"],
    ];

    for (const [frente, fondo] of paresTexto) {
      expect(
        razonContraste(frente, fondo),
        `Contraste insuficiente ${frente} sobre ${fondo}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("cumple AA para componentes UI (≥ 3,0:1) en bordes de campos, foco y acentos gráficos", () => {
    const paresBordes: ReadonlyArray<readonly [string, string]> = [
      ["input-border", "canvas"],
      ["input-border", "washi"],
      ["input-border-hover", "canvas"],
      ["focus", "canvas"],
      ["focus", "washi"],
      ["active-accent", "active-background"],
      ["fuji-accent", "fuji-background"],
    ];

    for (const [borde, fondo] of paresBordes) {
      expect(
        razonContraste(borde, fondo),
        `Contraste de borde/componente insuficiente ${borde} sobre ${fondo}`,
      ).toBeGreaterThanOrEqual(3.0);
    }
  });
});
