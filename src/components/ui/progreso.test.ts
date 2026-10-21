import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import ProgresoEstado from "./ProgresoEstado.astro";

describe("ProgresoEstado", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("marca el primer paso de una solicitud registrada", async () => {
    const html = await container.renderToString(ProgresoEstado, { props: { estado: "registrada" } });

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="1"');
    expect(html).toContain("1 de 7");
    expect(html).toContain("--progreso: 0.1429");
  });

  it("marca el paso actual de una solicitud en curso", async () => {
    const html = await container.renderToString(ProgresoEstado, { props: { estado: "en_curso" } });

    expect(html).toContain('aria-valuenow="5"');
    expect(html).toContain("Paso actual: En curso");
  });

  it("no dibuja progreso para estados fuera del flujo lineal", async () => {
    for (const estado of ["rechazada", "suspendida", "desconocida"]) {
      const html = await container.renderToString(ProgresoEstado, { props: { estado } });
      expect(html).not.toContain("progressbar");
    }
  });
});
