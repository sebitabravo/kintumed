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

  it("conserva los siete pasos discretos y un único actual para cada estado", async () => {
    const estados = [
      "registrada",
      "en_gestion_cama",
      "programada",
      "despachada",
      "en_curso",
      "entregada",
      "cerrada",
    ];

    for (const estado of estados) {
      const html = await container.renderToString(ProgresoEstado, { props: { estado } });
      expect(html.match(/<li\b/g)).toHaveLength(7);
      expect(html.match(/aria-current="step"/g)).toHaveLength(1);
      expect(html).toContain(`${estados.indexOf(estado) + 1} de 7`);
    }
  });

  it("usa fila flexible desde escritorio y composición vertical bajo lg", async () => {
    const html = await container.renderToString(ProgresoEstado, { props: { estado: "registrada" } });
    const lista = html.match(/<ol[^>]*class="([^"]*)"[^>]*>/)?.[1] ?? "";

    expect(lista).toContain("flex-col");
    expect(lista).toContain("xl:flex-row");
    expect(lista).toContain("xl:flex-nowrap");
    expect(lista).not.toContain("lg:flex-row");
    expect(lista).not.toContain("flex-wrap");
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

  it("distingue alcanzado, actual y pendiente sin depender solo del color (T10a/S2)", async () => {
    const html = await container.renderToString(ProgresoEstado, { props: { estado: "en_curso" } });

    // 4 alcanzados (grupo finalizado, con marca no cromática), 1 actual (aria-current) y 2 pendientes.
    expect(html.match(/border-finished-accent bg-finished-background text-ink/g)).toHaveLength(4);
    expect(html.match(/class="size-5 shrink-0"/g)).toHaveLength(4);
    expect(html.match(/border-brand bg-brand-soft font-semibold text-brand-strong/g)).toHaveLength(1);
    expect(html.match(/border-hairline bg-canvas text-body/g)).toHaveLength(2);
  });

  it("forma los hitos como píldoras Hanami (T10a/S2)", async () => {
    const html = await container.renderToString(ProgresoEstado, { props: { estado: "registrada" } });

    expect(html.match(/rounded-pill/g)).toHaveLength(7);
    expect(html.match(/min-h-11 min-w-0/g)).toHaveLength(7);
  });
});
