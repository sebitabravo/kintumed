import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AVISO_NO_CLINICO } from "@/lib/aviso";

const adaptador = vi.hoisted(() => ({ cargarHistorialSolicitud: vi.fn() }));
vi.mock("@/lib/supabase/historial", () => adaptador);
vi.mock("@/lib/supabase/admin", () => ({
  crearClienteAdmin: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }),
}));

import HistorialPage from "../pages/consola/historial/[id].astro";

const ID = "550e8400-e29b-41d4-a716-446655440000";
const VIEWER_ID = "550e8400-e29b-41d4-a716-446655440002";
const CARGADO = {
  solicitud: {
    id: ID,
    folio: 6001,
    estado: "registrada" as const,
    recibidaEn: "2026-10-20T12:00:00.000Z",
    clave: "Clave demo",
    destino: "Recinto demo",
  },
  entradas: [],
  estadoReconstruido: "registrada" as const,
};

const BOTON_IMPRIMIR = /<button(?=[^>]*\bdata-imprimir\b)(?=[^>]*\bhidden\b)[^>]*>Imprimir registro<\/button>/;

describe("impresión del historial /consola/historial/[id]", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarHistorialSolicitud.mockResolvedValue({ ok: true, historial: CARGADO });
  });

  const render = () =>
    container.renderToResponse(HistorialPage, {
      request: new Request(`http://localhost:4321/consola/historial/${ID}`),
      params: { id: ID },
      locals: {
        supabase: {},
        user: { id: VIEWER_ID, rol: "operadora", email: "operadora@kintumed.local" },
      } as unknown as App.Locals,
    });

  it("ofrece un botón Imprimir registro oculto hasta que el script lo habilita", async () => {
    const html = await (await render()).text();

    expect(html).toMatch(BOTON_IMPRIMIR);
  });

  it("agrega un encabezado solo para impresión con marca, folio y fecha de impresión", async () => {
    const html = await (await render()).text();

    expect(html).toMatch(/<div class="solo-imprimir[^"]*"/);
    expect(html).toContain("Kintumed");
    expect(html).toContain("N.º 6001");
    expect(html).toContain("data-fecha-impresion");
  });

  it("conserva el aviso no clínico en la página, sin ocultarlo para impresión", async () => {
    const html = await (await render()).text();

    expect(html).toMatch(new RegExp(`<div role="note"[^>]*>\\s*${AVISO_NO_CLINICO}`));
    expect(html).not.toMatch(/<div role="note"[^>]*no-imprimir/);
  });
});
