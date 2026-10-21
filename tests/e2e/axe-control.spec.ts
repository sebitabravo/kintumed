import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";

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
