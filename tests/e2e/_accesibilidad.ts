import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page } from "@playwright/test";

const requerir = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(requerir.resolve("axe-core/axe.min.js"), "utf8");
const ETIQUETAS_WCAG = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

export const expectSinViolacionesAxe = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    document.getAnimations().forEach((animacion) => {
      try {
        animacion.finish();
      } catch {
        // Algunas animaciones de navegador no aceptan finalización manual.
      }
    });
  });
  await page.addScriptTag({ content: AXE_SOURCE });
  await page.waitForFunction(
    () => {
      const entradas = Array.from(document.querySelectorAll("[data-entrar]"));
      const completas = () =>
        entradas.every((entrada) => {
          const animacionActiva = entrada
            .getAnimations()
            .some((animacion) => animacion.playState === "running");
          return getComputedStyle(entrada).opacity === "1" && !animacionActiva;
        });
      if (!completas()) return false;
      return new Promise<boolean>((resolver) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolver(completas())));
      });
    },
    undefined,
    { timeout: 5_000 },
  );
  const hallazgos = await page.evaluate(async (etiquetas: string[]) => {
    const axe = (window as unknown as {
      axe: {
        run: (
          contexto: Document,
          opciones: unknown,
        ) => Promise<{
          violations: Array<{
            id: string;
            impact?: string | null;
            nodes: Array<{ target: string[] }>;
          }>;
        }>;
      };
    }).axe;
    const resultado = await axe.run(document, { runOnly: { type: "tag", values: etiquetas } });
    return resultado.violations.map((violacion) => ({
      id: violacion.id,
      impacto: violacion.impact,
      nodos: violacion.nodes.map((nodo) => nodo.target.join(" ")),
    }));
  }, ETIQUETAS_WCAG);
  expect(hallazgos, "violaciones axe").toEqual([]);
};
