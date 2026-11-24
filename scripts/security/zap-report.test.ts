import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const checker = fileURLToPath(new URL("./zap-report.mjs", import.meta.url));

function check(input: string) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [checker], { input, encoding: "utf8" });
  return { status, stdout, stderr };
}

function report(...riskCodes: string[]) {
  return JSON.stringify({ site: [{ alerts: riskCodes.map((riskcode) => ({ riskcode })) }] });
}

describe("umbral de riesgo del baseline de ZAP", () => {
  it.each([[], ["0", "1"]].map((codes) => ({ codes })))("acepta un informe sin riesgo medio o alto", ({ codes }) => {
    expect(check(report(...codes))).toEqual({
      status: 0, stdout: "ZAP: sin alertas medias o altas.\n", stderr: "",
    });
  });

  it.each(["2", "3"])("falla aunque solo se registre una alerta de riesgo %s", (riskcode) => {
    expect(check(report("1", riskcode))).toEqual({
      status: 1, stdout: "", stderr: "ZAP: 1 alerta(s) de riesgo medio o alto.\n",
    });
  });

  it.each(["", "{}", report("otro")])("no aprueba un reporte inválido: %s", (input) => {
    expect(check(input)).toEqual({
      status: 3, stdout: "", stderr: "ZAP: reporte JSON inválido o incompleto.\n",
    });
  });
});
