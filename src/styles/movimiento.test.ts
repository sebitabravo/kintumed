import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync(new URL("./global.css", import.meta.url), "utf8");
const baseLayout = readFileSync(new URL("../layouts/BaseLayout.astro", import.meta.url), "utf8");

describe("movimiento de interfaz", () => {
  it("limita las animaciones existentes a duraciones aprobadas y sin trickle de carga", () => {
    expect(styles).not.toMatch(/1200ms|var\(--motion-progress\)|var\(--motion-pulse\)/);
    // D-112: la duración y la distancia son decisión del diseñador; el port usa los tokens de Hanami.
    expect(styles).toContain("--motion-distance: 8px");
    expect(styles).toContain("translateY(var(--motion-distance))");
    expect(styles).toContain("var(--motion-slow)");
    expect(styles).toContain(".entrada-js [data-entrar]:not([data-entrar] [data-entrar])");
    expect(styles).not.toMatch(/transition:\s*all\b/);
    expect(baseLayout).not.toContain("requestAnimationFrame");
    expect(baseLayout).not.toContain("textContent");
    expect(baseLayout).not.toContain("data-contador-visible");
  });

  it("elimina transforms animados bajo movimiento reducido", () => {
    const reduced = styles.slice(styles.indexOf("@media (prefers-reduced-motion: reduce)"));

    expect(reduced).toContain("animation: none !important");
    expect(reduced).toContain("transform: none !important");
    expect(reduced).toContain(".punto-pendiente");
    expect(reduced).toContain(".indicador-detalle");
    expect(styles.match(/@keyframes pulso-pendiente\s*\{([\s\S]*?)\n\}/)?.[1]).not.toContain("transform");
    expect(styles.match(/@keyframes entrar-elemento\s*\{([\s\S]*?)\n\}/)?.[1]).not.toContain("transform");
  });

  it("conserva opacidad en la transición de página sin desplazamiento con movimiento reducido", () => {
    expect(styles).toContain("@keyframes entrar-contenido-reducido");
    expect(styles).toContain("::view-transition-new(root)");
  });

  it("define conectores discretos con relleno por transformación y estado reducido estático", () => {
    expect(styles).toContain(".conector-paso");
    expect(styles).toContain('.conector-paso__relleno[data-conector="completo"]');
    expect(styles).toContain("transform: scaleX(1)");
    expect(styles).toContain(".conector-paso__relleno");
  });

  it("eleva únicamente tarjetas interactivas", () => {
    expect(styles).toContain(".tarjeta-interactiva:hover");
    expect(styles).toContain(".tarjeta-interactiva:focus-visible");
    expect(styles).not.toContain(".indicador-navegacion");
  });

  it("anima el colapso de la barra lateral dentro de duración aprobada y lo desactiva con movimiento reducido", () => {
    const reduced = styles.slice(styles.indexOf("@media (prefers-reduced-motion: reduce)"));

    expect(styles).toContain('.consola-shell[data-animando-barra="true"]');
    expect(styles).toContain("transition: grid-template-columns var(--motion-slow) var(--ease-standard)");
    expect(styles).toContain("transition: width var(--motion-slow) var(--ease-standard)");
    expect(reduced).toContain('.consola-shell[data-animando-barra="true"]');
  });

  it("escala la entrada de los shells con la pausa ma y la reduce a solo opacidad", () => {
    expect(styles).toContain("@keyframes entrar-bloque");
    expect(styles).toContain(".bloque-1");
    expect(styles).toContain("calc(var(--motion-ma) + var(--motion-stagger) * 2)");
    expect(styles.match(/@keyframes entrar-bloque\s*\{([\s\S]*?)\n\}/)?.[1]).toContain(
      "translateY(var(--motion-distance))",
    );
    expect(styles).toContain("@keyframes entrar-bloque-reducido");
    expect(
      styles.slice(styles.indexOf("@media (prefers-reduced-motion: reduce)")).includes(
        "entrar-bloque-reducido",
      ),
    ).toBe(true);
    expect(styles.match(/@keyframes entrar-bloque-reducido\s*\{([\s\S]*?)\n\}/)?.[1]).not.toContain("transform");
  });

  it("revela el título del hero y no se activa con movimiento reducido", () => {
    expect(styles).toContain("@keyframes revelar");
    // La animación vive dentro de no-preference: sin el media query nunca hay un estado oculto que recoger.
    const sinPreferencia = styles.slice(styles.indexOf("@media (prefers-reduced-motion: no-preference)"));
    const reduced = styles.slice(styles.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(sinPreferencia).toContain(".entrada-js [data-revelar]");
    expect(reduced).not.toContain("[data-revelar]");
  });
});
