import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync(new URL("./global.css", import.meta.url), "utf8");

// Los valores deben existir primero en DESIGN.md y calzar en el @theme de global.css.
describe("tokens Hanami en @theme", () => {
  it("redefine la paleta base con los valores washi e índigo ai", () => {
    for (const token of [
      "--color-ink: #1b2140",
      "--color-body: #363d5c",
      "--color-muted: #555c78",
      "--color-canvas: #fffefb",
      "--color-surface-soft: #f3f0f8",
      "--color-hairline: #e2dded",
      "--color-brand: #2c3a8a",
      "--color-brand-strong: #1f2a68",
      "--color-brand-soft: #e8ebf9",
      "--color-navy: #1f2a68",
      "--color-focus: #1b2140",
      "--color-input-border: #6a7194",
    ]) {
      expect(styles).toContain(token);
    }
  });

  it("incluye los tokens nuevos de Hanami: washi, fuji, cristal, radio píldora y sombra suave", () => {
    expect(styles).toContain("--color-washi: #faf7f1");
    expect(styles).toContain("--color-fuji-background: #ebe5fb");
    expect(styles).toContain("--color-fuji-accent: #6f58b4");
    expect(styles).toContain("--color-glass:");
    expect(styles).toContain("color-mix");
    expect(styles).toContain("--radius-pill");
    expect(styles).toContain("--shadow-soft");
  });

  it("usa la escala de movimiento Hanami con curva y pausa ma", () => {
    expect(styles).toContain("--ease-standard: cubic-bezier(0.22, 1, 0.36, 1)");
    expect(styles).toContain("--motion-fast: 140ms");
    expect(styles).toContain("--motion-press: 180ms");
    expect(styles).toContain("--motion-base: 280ms");
    expect(styles).toContain("--motion-slow: 360ms");
    expect(styles).toContain("--motion-stagger: 40ms");
    expect(styles).toContain("--motion-ma: 80ms");
    expect(styles).toContain("--motion-distance: 8px");
    expect(styles).toContain("--motion-lift: 2px");
  });

  it("deja el fondo washi y cifras tabulares como base de la interfaz", () => {
    expect(styles).toContain("font-variant-numeric: tabular-nums");
    expect(styles).toContain("background: var(--color-washi)");
  });
});

it("fija 44 px de alto para los selects de una línea en Safari (RNF-16)", () => {
  expect(styles).toMatch(/^ *select:not\(\[multiple\]\)\s*\{\s*height:\s*2\.75rem;/m);
});
