import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import EtiquetaEstado from "./EtiquetaEstado.astro";

describe("EtiquetaEstado", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("muestra el texto del estado y el grupo pendiente", async () => {
    const html = await container.renderToString(EtiquetaEstado, { props: { estado: "registrada" } });

    expect(html).toContain("Registrada");
    expect(html).toContain("bg-pending-background");
    expect(html).not.toContain("punto-pendiente");
  });

  it("renderiza la etiqueta solo con el color de fondo del grupo y sin punto de color", async () => {
    const html = await container.renderToString(EtiquetaEstado, {
      props: { estado: "en_gestion_cama", prefijo: "Estado: ", pulso: true },
    });

    expect(html).toContain("Estado: En gestión de cama");
    expect(html).toContain("bg-pending-background");
    expect(html).not.toContain("punto-pendiente");
  });

  it("usa el grupo de alerta y nunca muestra el identificador técnico", async () => {
    const html = await container.renderToString(EtiquetaEstado, { props: { estado: "rechazada" } });

    expect(html).toContain("Rechazada");
    expect(html).toContain("bg-alert-background");
    expect(html).toContain("border-alert-accent");
    expect(html).not.toContain("rechazada<");
  });

  it("delimita cada grupo con su acento como borde y usa el grupo neutro para estados sin grupo", async () => {
    const pendiente = await container.renderToString(EtiquetaEstado, { props: { estado: "registrada" } });
    const activo = await container.renderToString(EtiquetaEstado, { props: { estado: "despachada" } });
    const finalizado = await container.renderToString(EtiquetaEstado, { props: { estado: "entregada" } });
    const neutro = await container.renderToString(EtiquetaEstado, { props: { estado: "estado-inexistente" } });

    expect(pendiente).toContain("border-pending-accent");
    expect(activo).toContain("border-active-accent");
    expect(finalizado).toContain("border-finished-accent");
    expect(neutro).toContain("bg-fuji-background");
    expect(neutro).toContain("border-fuji-accent");
    expect(neutro).toContain("text-ink");
    expect(neutro).not.toContain("border-hairline");
  });
});
