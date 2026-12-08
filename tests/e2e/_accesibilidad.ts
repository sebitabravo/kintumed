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

const SELECTOR_CONTROLES = [
  "a[href]",
  "button",
  "summary",
  'input:not([type="hidden"])',
  "select",
  "textarea",
  '[role="button"]',
  '[role="checkbox"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="switch"]',
].join(", ");

const redondearPx = (valor: number): number => Math.round(valor * 100) / 100;

export const expectSinScrollHorizontal = async (page: Page, contexto = ""): Promise<void> => {
  const resultado = await page.evaluate(() => {
    const anchoVisible = document.documentElement.clientWidth;
    const anchoTotal = document.documentElement.scrollWidth;
    const desbordes: string[] = [];
    if (anchoTotal > anchoVisible) {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.right > anchoVisible + 0.5) {
          const texto = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
          const clase = String(el.className).slice(0, 40);
          desbordes.push(`${el.tagName.toLowerCase()}.${clase} right=${Math.round(rect.right)} (${texto})`);
          if (desbordes.length >= 5) break;
        }
      }
    }
    return { anchoVisible, anchoTotal, desbordes };
  });
  const mensaje =
    `scroll horizontal ${contexto}: scrollWidth=${resultado.anchoTotal} > ` +
    `clientWidth=${resultado.anchoVisible}; nodos=${resultado.desbordes.join(" | ")}`;
  expect(resultado.anchoTotal, mensaje).toBeLessThanOrEqual(resultado.anchoVisible);
};

export const expectObjetivosTactiles = async (page: Page, contexto = ""): Promise<void> => {
  const skipLink = page.locator('a[href="#contenido"]');
  if ((await skipLink.count()) > 0) {
    await skipLink.first().focus();
    await expect(skipLink.first(), `skip-link visible ${contexto}`).toBeVisible();
    const caja = await skipLink.first().boundingBox();
    expect(caja, `caja skip-link ${contexto}`).not.toBeNull();
    expect(redondearPx(caja!.width), `ancho skip-link ${contexto}`).toBeGreaterThanOrEqual(44);
    expect(redondearPx(caja!.height), `alto skip-link ${contexto}`).toBeGreaterThanOrEqual(44);
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });
  }

  const insuficientes = await page.evaluate((selector: string) => {
    const problemas: Array<{ control: string; width: number; height: number }> = [];
    const nodos = Array.from(document.querySelectorAll<HTMLElement>(selector));
    for (const el of nodos) {
      if (el.matches('a[href="#contenido"]')) continue;
      const detailsCerrado = el.closest("details:not([open])");
      if (detailsCerrado && el.closest("summary")?.parentElement !== detailsCerrado) continue;

      let objetivo: HTMLElement = el;
      if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
        const label =
          el.closest("label") ??
          (el.id ? document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(el.id)}"]`) : null);
        if (label) objetivo = label;
      }

      const estilo = getComputedStyle(objetivo);
      if (estilo.display === "none" || estilo.visibility === "hidden") continue;
      const rect = objetivo.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      // Omite controles ocultos solo para lector de pantalla (.sr-only).
      if (rect.width <= 1 && rect.height <= 1 && estilo.overflow === "hidden") continue;

      const width = Math.round(rect.width * 100) / 100;
      const height = Math.round(rect.height * 100) / 100;
      if (width < 44 || height < 44) {
        const nombre =
          objetivo.getAttribute("aria-label") ||
          objetivo.textContent?.trim().replace(/\s+/g, " ").slice(0, 50) ||
          objetivo.id ||
          objetivo.tagName.toLowerCase();
        problemas.push({ control: `${objetivo.tagName.toLowerCase()}[${nombre}]`, width, height });
      }
    }
    return problemas;
  }, SELECTOR_CONTROLES);

  expect(insuficientes, `objetivos táctiles < 44x44 px ${contexto}`).toEqual([]);
};

export const expectFocoVisibleYTeclado = async (
  page: Page,
  opciones: { contexto?: string; maxPasos?: number } = {},
): Promise<void> => {
  const { contexto = "", maxPasos = 30 } = opciones;
  const hayControles = await page.evaluate((selector: string) => {
    return Array.from(document.querySelectorAll<HTMLElement>(selector)).some((el) => {
      if (el.matches(":disabled")) return false;
      const detailsCerrado = el.closest("details:not([open])");
      if (detailsCerrado && el.closest("summary")?.parentElement !== detailsCerrado) return false;
      const estilo = getComputedStyle(el);
      if (estilo.display === "none" || estilo.visibility === "hidden") return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }, SELECTOR_CONTROLES);

  if (!hayControles) return;

  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });

  const sinIndicador: Array<{ control: string; outline: string; boxShadow: string }> = [];
  const visitados = new Set<string>();
  let primero = "";

  for (let paso = 0; paso < maxPasos; paso += 1) {
    await page.keyboard.press("Tab");
    const estado = await page.evaluate(() => {
      const activo = document.activeElement as HTMLElement | null;
      if (!activo || activo === document.body || activo === document.documentElement) return null;
      const estilo = getComputedStyle(activo);
      const outlineWidth = Number.parseFloat(estilo.outlineWidth) || 0;
      const tieneOutline =
        estilo.outlineStyle !== "none" &&
        outlineWidth >= 2 &&
        estilo.outlineColor !== "rgba(0, 0, 0, 0)" &&
        estilo.outlineColor !== "transparent";
      const tieneRing = estilo.boxShadow !== "none" && estilo.boxShadow.trim() !== "";
      const nombre =
        activo.getAttribute("aria-label") ||
        activo.textContent?.trim().replace(/\s+/g, " ").slice(0, 40) ||
        activo.id ||
        activo.getAttribute("name") ||
        activo.tagName.toLowerCase();
      const rect = activo.getBoundingClientRect();
      const href = activo.getAttribute("href") ?? "";
      const clave = `${activo.tagName}:${activo.id}:${href}:${Math.round(rect.top)}:${Math.round(rect.left)}:${nombre}`;
      return {
        clave,
        control: `${activo.tagName.toLowerCase()}[${nombre}]`,
        visible: tieneOutline || tieneRing,
        outline: `${estilo.outlineStyle} ${estilo.outlineWidth} ${estilo.outlineColor}`,
        boxShadow: estilo.boxShadow,
      };
    });

    if (!estado) {
      if (visitados.size > 0) break;
      continue;
    }
    if (!primero) primero = estado.clave;
    else if (estado.clave === primero) break;

    visitados.add(estado.clave);
    if (!estado.visible) {
      sinIndicador.push({
        control: estado.control,
        outline: estado.outline,
        boxShadow: estado.boxShadow,
      });
    }
  }

  expect(visitados.size, `navegación por Tab ${contexto}`).toBeGreaterThan(0);
  expect(sinIndicador, `controles sin indicador de foco visible ${contexto}`).toEqual([]);
};

export const expectSinSolapamientoControles = async (page: Page, contexto = ""): Promise<void> => {
  const solapes = await page.evaluate((selector: string) => {
    const cajas: Array<{ nombre: string; left: number; top: number; right: number; bottom: number }> = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      if (el.matches('a[href="#contenido"]')) continue;
      const detailsCerrado = el.closest("details:not([open])");
      if (detailsCerrado && el.closest("summary")?.parentElement !== detailsCerrado) continue;
      const estilo = getComputedStyle(el);
      if (estilo.display === "none" || estilo.visibility === "hidden" || estilo.opacity === "0") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      const nombre = (el.getAttribute("aria-label") || el.textContent || el.tagName)
        .trim().replace(/\s+/g, " ").slice(0, 30);
      cajas.push({ nombre, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
    }
    const hallazgos: string[] = [];
    for (let i = 0; i < cajas.length; i += 1) {
      const a = cajas[i]!;
      for (let j = i + 1; j < cajas.length; j += 1) {
        const b = cajas[j]!;
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x <= 1 || y <= 1) continue;
        const areaInter = x * y;
        const areaMenor = Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top));
        if (areaMenor > 0 && areaInter / areaMenor > 0.12) {
          hallazgos.push(`${a.nombre} <> ${b.nombre}`);
          if (hallazgos.length >= 5) return hallazgos;
        }
      }
    }
    return hallazgos;
  }, SELECTOR_CONTROLES);

  expect(solapes, `controles interactivos solapados ${contexto}`).toEqual([]);
};
