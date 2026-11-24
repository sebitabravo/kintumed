import { constants } from "node:fs";
import { access, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { launch } from "chrome-launcher";
import lighthouse from "lighthouse";
import { evaluateBudgets } from "./presupuestos.mjs";

const usage = "Uso: pnpm test:lighthouse [URL HTTP(S); por defecto http://127.0.0.1:4321]";

async function run(args) {
  if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
    console.log(usage);
    return;
  }
  const url = URL.parse(args[0] ?? "http://127.0.0.1:4321");
  if (args.length > 1 || !url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${usage}. No incluyas credenciales.`);
  }

  process.env.CHROME_PATH ||= chromium.executablePath();
  try {
    await access(process.env.CHROME_PATH, constants.X_OK);
  } catch {
    throw new Error("Chromium no disponible. Ejecuta `pnpm exec playwright install chromium` o revisa CHROME_PATH.");
  }

  const chrome = await launch({ chromeFlags: ["--headless"] });
  try {
    const result = await lighthouse(url.href, {
      port: chrome.port,
      logLevel: "error",
      onlyCategories: ["performance", "accessibility", "best-practices"],
      output: ["json", "html"],
    });
    if (!Array.isArray(result?.report) || result.report.length !== 2) {
      throw new Error("No se generaron ambos formatos del reporte.");
    }

    const [json, html] = result.report;
    const base = "lighthouse-report";
    await mkdir(base, { recursive: true, mode: 0o700 });
    const prefix = new Date().toISOString().replaceAll(":", "-");
    const dir = await mkdtemp(join(base, `${prefix}-`));
    await writeFile(join(dir, "report.json"), json);
    await writeFile(join(dir, "report.html"), html);
    console.log(`Reportes: ${dir}/report.{json,html}`);

    const { rows, pass } = evaluateBudgets(result.lhr);
    console.table(rows.map(({ metric, value, limit, operator, pass }) => {
      const unit = ["LCP", "TBT"].includes(metric) ? " ms" : "";
      return {
        Métrica: metric,
        Valor: value === null ? "No disponible" : `${value}${unit}`,
        Umbral: `${operator} ${limit}${unit}`,
        Resultado: pass ? "Cumple" : "No cumple",
      };
    }));
    if (result.lhr.runtimeError) throw new Error(`Medición inválida (${result.lhr.runtimeError.code}).`);
    if (!pass) process.exitCode = 1;
  } finally {
    chrome.kill();
  }
}

try {
  await run(process.argv.slice(2));
} catch (error) {
  console.error(`Lighthouse: ${error.message}`);
  process.exitCode = 1;
}
