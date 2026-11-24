import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { expectSinViolacionesAxe } from "./_accesibilidad";

// Control de axe-core (D-64): el runner debe reportar una violación conocida. Sin este control, un verde de axe
// no probaría nada. Si esta prueba falla, las pruebas de accesibilidad de admin-kin028 no son confiables.
const requerir = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(requerir.resolve("axe-core/axe.min.js"), "utf8");

test("control: axe reporta una imagen sin texto alternativo", async ({ page }) => {
  await page.setContent('<main><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></main>');
  await page.addScriptTag({ content: AXE_SOURCE });
  const ids = await page.evaluate(async () => {
    const axe = (window as unknown as {
      axe: { run: (contexto: Document, opciones: unknown) => Promise<{ violations: { id: string }[] }> };
    }).axe;
    const resultado = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } });
    return resultado.violations.map((violacion) => violacion.id);
  });
  expect(ids).toContain("image-alt");
});

test("control: axe reporta texto con contraste inferior a 4.5:1", async ({ page }) => {
  await page.setContent(
    '<!doctype html><html lang="es"><head><title>Contraste</title></head>' +
      '<body style="background: rgb(255, 255, 255)">' +
      '<main><p style="color: rgb(153, 153, 153); font-size: 16px">Texto con bajo contraste</p></main>' +
      "</body></html>",
  );
  await page.addScriptTag({ content: AXE_SOURCE });
  const ids = await page.evaluate(async () => {
    const axe = (window as unknown as {
      axe: { run: (contexto: Document, opciones: unknown) => Promise<{ violations: { id: string }[] }> };
    }).axe;
    const resultado = await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    });
    return resultado.violations.map((violacion) => violacion.id);
  });
  expect(ids).toContain("color-contrast");
});

test("control: espera una entrada de opacidad registrada después del snapshot", async ({ page }) => {
  await page.setContent(`
    <!doctype html>
    <html lang="es">
      <head>
        <title>Prueba de entrada accesible</title>
        <style>
          body { background: white; }
          [data-entrar] { color: rgb(55, 65, 81); }
        </style>
      </head>
      <body>
        <main><p data-entrar>Texto para contraste</p></main>
        <script>
          const entrada = document.querySelector("[data-entrar]");
          const observador = new MutationObserver((cambios) => {
            const seInyectoScript = cambios.some((cambio) =>
              Array.from(cambio.addedNodes).some((nodo) => nodo instanceof HTMLScriptElement),
            );
            if (!seInyectoScript) return;
            document.documentElement.dataset.entradaTardia = "registrada";
            entrada.animate([{ opacity: 0.5 }, { opacity: 1 }], {
              duration: 1000,
              easing: "linear",
              fill: "both",
            });
            observador.disconnect();
          });
          observador.observe(document.head, { childList: true });
        </script>
      </body>
    </html>
  `);

  await expectSinViolacionesAxe(page);
  await expect(page.locator("html")).toHaveAttribute("data-entrada-tardia", "registrada");
});
