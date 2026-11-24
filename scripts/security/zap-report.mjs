import { readFileSync } from "node:fs";

function countBlockingAlerts(input) {
  const sites = JSON.parse(input)?.site;
  if (!Array.isArray(sites) || sites.length === 0) throw new Error();

  let count = 0;
  for (const site of sites) {
    if (!Array.isArray(site?.alerts)) throw new Error();
    for (const alert of site.alerts) {
      const code = alert?.riskcode;
      if (!["0", "1", "2", "3"].includes(code)) throw new Error();
      if (code === "2" || code === "3") count++;
    }
  }
  return count;
}

try {
  const count = countBlockingAlerts(readFileSync(0, "utf8"));
  if (count > 0) {
    console.error(`ZAP: ${count} alerta(s) de riesgo medio o alto.`);
    process.exitCode = 1;
  } else {
    console.log("ZAP: sin alertas medias o altas.");
  }
} catch {
  console.error("ZAP: reporte JSON inválido o incompleto.");
  process.exitCode = 3;
}
