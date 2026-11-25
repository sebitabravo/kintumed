import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const adaptador = vi.hoisted(() => ({ listarExportaciones: vi.fn() }));
vi.mock("@/lib/supabase/exportacion", () => adaptador);

import ExportacionPage from "./consola/exportacion.astro";

describe("/consola/exportacion (KIN-027)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.listarExportaciones.mockResolvedValue([]);
  });

  const render = (rol: string) =>
    container.renderToResponse(ExportacionPage, {
      request: new Request("http://localhost:4321/consola/exportacion"),
      locals: {
        supabase: {},
        user: { id: "u1", rol, email: `${rol}@kintumed.local` },
      } as unknown as App.Locals,
    });

  it("muestra el formulario solo a jefatura", async () => {
    const jefatura = await render("jefatura");
    expect(jefatura.status).toBe(200);
    expect(await jefatura.text()).toContain("Generar archivo");

    const auditor = await render("auditor");
    expect(auditor.status).toBe(200);
    expect(await auditor.text()).not.toContain("Generar archivo");
  });

  it("rechaza a tripulación", async () => {
    const respuesta = await render("tripulacion");
    expect(respuesta.status).toBe(403);
  });

  it("separa los campos del registro de exportaciones en móvil con hairline", async () => {
    adaptador.listarExportaciones.mockResolvedValue([
      {
        id: "exp-1",
        desde: "2026-03-01",
        hasta: "2026-03-10",
        formato: "csv",
        filas: 12,
        generadoEn: "2026-03-11T15:00:00.000Z",
        hashSha256: "abc123",
      },
    ]);
    const respuesta = await render("jefatura");
    const html = await respuesta.text();
    expect(html).toMatch(/role="region" tabindex="0" aria-label="Tabla del registro de exportaciones"/);
    const movil = html.split('data-vista-adaptable="movil"')[1] ?? "";

    expect(movil).toMatch(/<dl[^>]*divide-y divide-hairline/);
    expect(movil).toContain("text-muted");
  });
});