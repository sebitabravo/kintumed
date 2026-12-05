import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const adaptador = vi.hoisted(() => ({
  cargarFat: vi.fn(),
  cargarTiposIncidente: vi.fn(),
  cargarRecintosVigentes: vi.fn(),
  cargarDestinoRecinto: vi.fn(),
  cargarResumenCierre: vi.fn(),
}));
vi.mock("@/lib/supabase/fat", () => ({ cargarFat: adaptador.cargarFat }));
vi.mock("@/lib/supabase/incidentes", () => ({ cargarTiposIncidente: adaptador.cargarTiposIncidente }));
vi.mock("@/lib/supabase/recintos", () => ({ cargarRecintosVigentes: adaptador.cargarRecintosVigentes }));
vi.mock("@/lib/supabase/destino-entrega", () => ({ cargarDestinoRecinto: adaptador.cargarDestinoRecinto }));
vi.mock("@/lib/supabase/cierre", () => ({ cargarResumenCierre: adaptador.cargarResumenCierre }));
// La isla de hitos usa IDB y la cola del navegador: el stub renderiza FatHitos sin cola, que es el checklist impreso.
vi.mock("@/components/pwa/FatHitosCola", async () => {
  const { h } = await import("preact");
  const { default: FatHitos } = await vi.importActual<typeof import("@/components/pwa/FatHitos")>(
    "@/components/pwa/FatHitos",
  );
  return { default: ({ fat }: { fat: unknown }) => h(FatHitos, { fat: fat as never }) };
});
vi.mock("@/components/pwa/RegistroSignosIncidente", () => ({ default: () => null }));
vi.mock("@/components/pwa/RegistroEntrega", () => ({ default: () => null }));
vi.mock("@/components/pwa/CierreAtencion", () => ({ default: () => null }));
vi.mock("@/components/pwa/sync/IndicadorCola", () => ({ default: () => null }));

import FichaPage from "../pages/pwa/atenciones/[id].astro";

const ID = "550e8400-e29b-41d4-a716-446655440010";
const TRIPULACION_ID = "550e8400-e29b-41d4-a716-446655440011";
const FAT = {
  id: ID,
  numero: 4321,
  estado: "programada",
  pacienteCodigo: "PAC-0001",
  origen: "Origen demo",
  destino: "Destino demo",
  programadaPara: null,
  tipoMovil: "Básico",
  solicitudEstado: "programada",
  motivoSuspension: null,
  hitos: [],
  documentos: [
    { id: 1, nombre: "Pliego de traslado demo", marcado: true },
    { id: 2, nombre: "Ficha de salida demo", marcado: false },
  ],
  preparaciones: [{ id: 1, codigo: "ASEO-1", nombre: "Aseo demo", vigente: true, marcado: false }],
  requerimientos: ["Oxígeno"],
};

describe("impresión de la ficha /pwa/atenciones/[id]", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarFat.mockResolvedValue({ ok: true, fat: FAT });
    adaptador.cargarTiposIncidente.mockResolvedValue({ ok: true, tipos: [] });
    adaptador.cargarRecintosVigentes.mockResolvedValue({ ok: true, recintos: [] });
    adaptador.cargarDestinoRecinto.mockResolvedValue(null);
    adaptador.cargarResumenCierre.mockResolvedValue({ ok: true, resumen: { faltantes: [] } });
  });

  const render = () =>
    container.renderToResponse(FichaPage, {
      request: new Request(`http://localhost:4321/pwa/atenciones/${ID}`),
      params: { id: ID },
      locals: {
        supabase: {},
        user: { id: TRIPULACION_ID, rol: "tripulacion", email: "tripulacion@kintumed.local" },
      } as unknown as App.Locals,
    });

  it("ofrece Imprimir registro y encabezado de impresión con el número de FAT", async () => {
    const html = await (await render()).text();

    expect(html).toContain("data-imprimir");
    expect(html).toContain("Imprimir registro");
    expect(html).toMatch(/<div class="solo-imprimir[^"]*"/);
    expect(html).toContain("FAT N.º 4321");
  });

  it("imprime el estado de cada documento y preparación como texto, junto al checklist en pantalla", async () => {
    const html = await (await render()).text();

    expect(html).toContain('role="checkbox"');
    expect(html).toMatch(/<span class="solo-imprimir[^"]*">Pliego de traslado demo: Marcado<\/span>/);
    expect(html).toMatch(/<span class="solo-imprimir[^"]*">Ficha de salida demo: Sin marcar<\/span>/);
    expect(html).toMatch(/<span class="solo-imprimir[^"]*">Aseo demo: Sin marcar<\/span>/);
  });

  it("excluye de la impresión los formularios de signos, entrega y cierre", async () => {
    const html = await (await render()).text();

    expect(html.split('class="bloque bloque-5 no-imprimir"').length - 1).toBe(3);
  });
});
