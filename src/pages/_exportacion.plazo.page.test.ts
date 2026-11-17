import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const adaptador = vi.hoisted(() => ({ listarExportaciones: vi.fn() }));
vi.mock("@/lib/supabase/exportacion", () => adaptador);

import ExportacionPage from "./consola/exportacion.astro";

const registro = (hasta: string, generadoEn: string) => ({
  id: "e1",
  desde: "2026-11-01",
  hasta,
  formato: "csv",
  filas: 3,
  hashSha256: "a".repeat(64),
  generadoEn,
});

describe("/consola/exportacion: plazo de entrega (SLA-03)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  beforeEach(() => vi.clearAllMocks());

  const render = async () => {
    const respuesta = await container.renderToResponse(ExportacionPage, {
      request: new Request("http://localhost:4321/consola/exportacion"),
      locals: {
        supabase: {},
        user: { id: "u1", rol: "jefatura", email: "jefatura@kintumed.local" },
      } as unknown as App.Locals,
    });
    return respuesta.text();
  };

  it("marca como cumplida una entrega al día hábil siguiente del cierre", async () => {
    adaptador.listarExportaciones.mockResolvedValue([registro("2026-11-30", "2026-12-01T15:00:00.000Z")]);
    const html = await render();
    expect(html).toContain("Entrega (SLA-03)");
    expect(html).toContain("Cumple");
    expect(html).not.toContain("Fuera de plazo");
  });

  it("marca fuera de plazo una entrega con más de un día hábil", async () => {
    adaptador.listarExportaciones.mockResolvedValue([registro("2026-11-30", "2026-12-04T15:00:00.000Z")]);
    const html = await render();
    expect(html).toContain("Fuera de plazo");
    expect(html).toContain("4 días hábiles");
  });

  it("descarga sin el router cliente para que cada clic registre una sola exportación", async () => {
    adaptador.listarExportaciones.mockResolvedValue([]);
    const html = await render();
    expect(html).toMatch(/<form[^>]*action="\/api\/exportacion"[^>]*data-astro-reload|<form[^>]*data-astro-reload[^>]*action="\/api\/exportacion"/);
  });
});
