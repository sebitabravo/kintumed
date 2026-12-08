import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(new URL("../../.github/workflows/smoke.yml", import.meta.url), "utf8");

describe("workflow de humo posdespliegue", () => {
  it("valida y prueba el SHA que Vercel promovió a producción", () => {
    expect(workflow).toContain("DEPLOYMENT_SHA: ${{ github.event.client_payload.git.sha || '' }}");
    expect(workflow).toContain('[[ "$DEPLOYMENT_SHA" =~ ^[0-9a-f]{40}$ ]]');
    expect(workflow).toContain("ref: ${{ steps.commit.outputs.ref }}");
    expect(workflow.indexOf("Validar commit promovido")).toBeLessThan(
      workflow.indexOf("actions/checkout@"),
    );
  });

  it("usa el SHA del evento manual para el código de develop", () => {
    expect(workflow).toContain('if [[ "$GITHUB_EVENT_NAME" == repository_dispatch ]]; then');
    expect(workflow).toContain("printf 'ref=%s\\n' \"$GITHUB_SHA\"");
  });
});
