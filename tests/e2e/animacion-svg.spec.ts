import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("el login usa el símbolo de ruta decorativo y termina sus animaciones breves", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login");

  const simbolo = page.locator('[data-simbolo-ruta="login"]');
  await expect(simbolo).toHaveAttribute("aria-hidden", "true");
  await page.waitForTimeout(600);

  const animacionesActivas = await page.evaluate(() =>
    document.getAnimations().filter((animacion) => animacion.playState === "running" || animacion.pending)
      .length,
  );
  expect(animacionesActivas).toBe(0);
});

test("movimiento reducido conserva el contenido y evita transforms animados", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");

  await expect(page.locator("[data-entrar]")).toBeVisible();
  await page.addStyleTag({ content: "astro-dev-toolbar { display: none !important; }" });
  mkdirSync("odd/capturas/rediseno", { recursive: true });
  await page.screenshot({ path: "odd/capturas/rediseno/reducido-login.png", fullPage: true });
  const transformsAnimados = await page.locator("[data-entrar]").evaluateAll((elementos) =>
    elementos.flatMap((elemento) => elemento.getAnimations()).some((animacion) =>
      ((animacion.effect as KeyframeEffect | null)?.getKeyframes() as Array<{ transform?: unknown }> | undefined)
        ?.some((frame) => typeof frame.transform === "string" && frame.transform !== "none"),
    ),
  );
  expect(transformsAnimados).toBe(false);
});

test("el contenido de entrada arranca oculto y Motion lo revela sin parpadeo", async ({ context, page }) => {
  // Muestrea la opacidad desde el primer frame: el contenido no puede verse antes de su entrada.
  await context.addInitScript(() => {
    const muestras: number[] = [];
    (window as unknown as { __opacidades: number[] }).__opacidades = muestras;
    const paso = () => {
      const elemento = document.querySelector<HTMLElement>("[data-entrar]");
      if (elemento) muestras.push(Number(getComputedStyle(elemento).opacity));
      if (muestras.length < 30) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login");
  await page.waitForTimeout(700);

  const opacidades = await page.evaluate(() => (window as unknown as { __opacidades: number[] }).__opacidades);
  expect(opacidades[0]).toBe(0);
  const ultima = await page.locator("[data-entrar]").first().evaluate((el) => getComputedStyle(el).opacity);
  expect(ultima).toBe("1");
});
