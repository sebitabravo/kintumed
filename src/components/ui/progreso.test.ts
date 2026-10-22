import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import ProgresoEstado from "./ProgresoEstado.astro";

describe("ProgresoEstado", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("presenta pasos discretos y marca el estado registrado como actual", async () => {
    const html = await container.renderToString(ProgresoEstado, { props: { estado: "registrada" } });

    expect(html).toContain('<ol aria-label="Progreso del traslado"');
    expect(html).toContain('aria-current="step"');
    expect(html).toContain("1 de 7");
    expect(html).toContain("Paso actual: Registrada");
    expect(html).not.toContain("progressbar");
    expect(html).not.toContain("aria-valuenow");
    expect(html).not.toContain("--progreso");
  });

  it("marca el paso actual de una solicitud en curso", async () => {
    const html = await container.renderToString(ProgresoEstado, { props: { estado: "en_curso" } });

    expect(html).toContain('aria-current="step"');
    expect(html).toContain("Paso actual: En curso");
    expect(html).not.toContain("progressbar");
  });

  it("representa los conectores con el índice real del paso y sin semántica de barra", async () => {
    const html = await container.renderToString(ProgresoEstado, { props: { estado: "en_curso" } });
    const conectores = html.match(/data-conector="(?:completo|pendiente)"/g) ?? [];
    const completos = html.match(/data-conector="completo"/g) ?? [];

    expect(conectores).toHaveLength(6);
    expect(completos).toHaveLength(4);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('role="progressbar"');
    expect(html).not.toContain("aria-valuenow");
  });

  it("no dibuja progreso para estados fuera del flujo lineal", async () => {
    for (const estado of ["rechazada", "suspendida", "desconocida"]) {
      const html = await container.renderToString(ProgresoEstado, { props: { estado } });
      expect(html).not.toContain('<ol aria-label="Progreso del traslado"');
    }
  });
});
