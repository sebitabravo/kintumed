import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const adaptadorFat = vi.hoisted(() => ({ cargarFat: vi.fn(), cargarAtencionesAsignadas: vi.fn() }));
const adaptadorCierre = vi.hoisted(() => ({ cargarResumenCierre: vi.fn() }));
vi.mock("@/lib/supabase/fat", () => adaptadorFat);
vi.mock("@/lib/supabase/cierre", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/supabase/cierre")>();
  return {
    ...original,
    cargarResumenCierre: (...args: unknown[]) => adaptadorCierre.cargarResumenCierre(...args),
  };
});

import AtencionesDetallePage from "./pwa/atenciones/[id].astro";
import AtencionesPage from "./pwa/atenciones/index.astro";
import AtencionSingularPage from "./pwa/atencion/[id].astro";
import PwaIndexPage from "./pwa/index.astro";

const ID = "550e8400-e29b-41d4-a716-446655440000";
const ACTOR_ID = "550e8400-e29b-41d4-a716-446655440001";

const FAT_SINTETICA = {
  id: ID,
  numero: 7001,
  estado: "despachada",
  solicitudEstado: "despachada",
  motivoSuspension: null,
  pacienteCodigo: "PAC-0001",
  origen: "Recinto demo alfa",
  destino: "Recinto demo beta",
  programadaPara: "2026-10-28T14:00:00.000Z",
  tipoMovil: "Móvil demo alfa",
  requerimientos: ["Requerimiento demo alfa"],
  hitos: [
    {
      id: "1",
      codigo: "despacho",
      orden: 1,
      registrado: { id: "h-1", ocurridoEn: "2026-10-28T13:30:00.000Z" },
    },
  ],
  documentos: [{ id: 1, nombre: "Documento demo alfa", marcado: false }],
  preparaciones: [
    { id: 1, codigo: "prep_demo", nombre: "Preparación demo alfa", vigente: true, marcado: false },
  ],
};

describe("ficha FAT e infraestructura PWA en /pwa (KIN-016)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({
      name: "@astrojs/preact",
      entrypoint: "@astrojs/preact/client.js",
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    adaptadorFat.cargarFat.mockResolvedValue({ ok: true, fat: FAT_SINTETICA });
    adaptadorFat.cargarAtencionesAsignadas.mockResolvedValue({ ok: true, atenciones: [] });
    adaptadorCierre.cargarResumenCierre.mockResolvedValue({ ok: false, motivo: "error" });
  });

  const renderDetalle = (
    componente: typeof AtencionesDetallePage,
    rutaBase: "/pwa/atenciones" | "/pwa/atencion",
    rol: string,
    id = ID,
  ) =>
    container.renderToResponse(componente, {
      request: new Request(`http://localhost:4321${rutaBase}/${id}`),
      params: { id },
      locals: {
        supabase: {},
        user: { id: ACTOR_ID, rol, email: `${rol}@kintumed.local` },
      } as unknown as App.Locals,
    });

  it.each([
    ["/pwa/atenciones", AtencionesDetallePage],
    ["/pwa/atencion", AtencionSingularPage],
  ] as const)(
    "sirve la ficha FAT y el manifiesto en %s/[id]",
    async (rutaBase, componente) => {
      const respuesta = await renderDetalle(componente, rutaBase, "tripulacion");
      const html = await respuesta.text();

      expect(respuesta.status).toBe(200);
      expect(html).toContain("FAT N.º 7001");
      expect(html).toContain("PAC-0001");
      expect(html).toContain('rel="manifest"');
      expect(html).toContain('href="/manifest.webmanifest"');
      expect(html).toContain('href="/icons/icono-maestro.svg"');
      expect(html).not.toContain('rel="apple-touch-icon"');
      expect(html).toContain('name="theme-color"');
      expect(html).toContain('content="#2C3A8A"');
      expect(html).toContain(`data-usuario-id="${ACTOR_ID}"`);
      expect(adaptadorFat.cargarFat).toHaveBeenCalledWith({}, ID);
    },
  );

  it("adopta la entrada escalonada Hanami y las píldoras fuji (T8/S2, DESIGN.md, D-112)", async () => {
    // Lista de atenciones: encabezado y contenido escalonados, tarjetas interactivas.
    adaptadorFat.cargarAtencionesAsignadas.mockResolvedValueOnce({
      ok: true,
      atenciones: [{ ...FAT_SINTETICA, numero: 7001 }],
    });
    const lista = await container.renderToResponse(AtencionesPage, {
      request: new Request("http://localhost:4321/pwa/atenciones"),
      locals: {
        supabase: {},
        user: { id: ACTOR_ID, rol: "tripulacion", email: "tripulacion@kintumed.local" },
      } as unknown as App.Locals,
    });
    const htmlLista = await lista.text();

    expect(htmlLista).toContain("bloque bloque-1");
    expect(htmlLista).toContain("bloque bloque-2");
    expect(htmlLista).toContain("tarjeta-interactiva");

    // Ficha: jerarquía en bloques y requerimientos como píldoras informativas en fuji.
    const ficha = await renderDetalle(AtencionesDetallePage, "/pwa/atenciones", "tripulacion");
    const htmlFicha = await ficha.text();

    expect(htmlFicha).toContain("bloque bloque-1");
    expect(htmlFicha).toContain("bloque bloque-2");
    expect(htmlFicha).toContain("rounded-pill");
    expect(htmlFicha).toContain("bg-fuji-background");
  });

  it("destaca el enlace Volver a las atenciones con flecha izquierda y subrayado visible", async () => {
    const ficha = await renderDetalle(AtencionesDetallePage, "/pwa/atenciones", "tripulacion");
    const html = await ficha.text();
    const enlace = Array.from(html.matchAll(/<a[^>]*href="\/pwa\/atenciones"[^>]*>[\s\S]*?<\/a>/g), ([tag]) => tag)
      .find((tag) => tag.includes("Volver a las atenciones")) ?? "";
    const clasesEnlace = (enlace.match(/class="([^"]*)"/)?.[1] ?? "").split(/\s+/);

    expect(enlace).toContain("<svg");
    expect(enlace).toContain('aria-hidden="true"');
    expect(clasesEnlace).toContain("text-brand");
    expect(enlace).toMatch(/<span[^>]*class="[^"]*\bunderline\b[^"]*"[^>]*>Volver a las atenciones<\/span>/);
  });

  it("la entrada /pwa devuelve al auditor a su inicio de consola", async () => {
    const respuesta = await container.renderToResponse(PwaIndexPage, {
      request: new Request("http://localhost:4321/pwa"),
      locals: {
        supabase: {},
        user: { id: ACTOR_ID, rol: "auditor", email: "auditor@kintumed.local" },
      } as unknown as App.Locals,
    });
    expect(respuesta.status).toBe(302);
    expect(respuesta.headers.get("Location")).toBe("/consola");
  });

  it("rechaza la vista de ficha para un rol distinto de tripulacion sin consultar la BD", async () => {
    const respuesta = await renderDetalle(AtencionSingularPage, "/pwa/atencion", "operadora");
    const html = await respuesta.text();

    expect(respuesta.status).toBe(403);
    expect(html).toContain("Esta pantalla está disponible para la tripulación asignada.");
    expect(adaptadorFat.cargarFat).not.toHaveBeenCalled();
  });

  it("responde 503 si no se pudo cargar la ficha FAT", async () => {
    adaptadorFat.cargarFat.mockResolvedValueOnce({ ok: false, motivo: "error" });

    const respuesta = await renderDetalle(AtencionesDetallePage, "/pwa/atenciones", "tripulacion");

    expect(respuesta.status).toBe(503);
  });

  it("responde 503 si no se pudo cargar la lista de atenciones", async () => {
    adaptadorFat.cargarAtencionesAsignadas.mockResolvedValueOnce({ ok: false, motivo: "error" });

    const respuesta = await container.renderToResponse(AtencionesPage, {
      request: new Request("http://localhost:4321/pwa/atenciones"),
      locals: {
        supabase: {},
        user: { id: ACTOR_ID, rol: "tripulacion", email: "tripulacion@kintumed.local" },
      } as unknown as App.Locals,
    });

    expect(respuesta.status).toBe(503);
  });

  it("devuelve 404 en /pwa/atencion/[id] cuando el UUID es inválido", async () => {
    const respuesta = await renderDetalle(
      AtencionSingularPage,
      "/pwa/atencion",
      "tripulacion",
      "invalido",
    );
    const html = await respuesta.text();

    expect(respuesta.status).toBe(404);
    expect(html).toContain("No se encontró la atención asignada.");
    expect(adaptadorFat.cargarFat).not.toHaveBeenCalled();
  });

  it("redirige /pwa a /pwa/atenciones cuando inicia como tripulación (start_url de la PWA)", async () => {
    const respuesta = await container.renderToResponse(PwaIndexPage, {
      request: new Request("http://localhost:4321/pwa"),
      locals: {
        supabase: {},
        user: { id: ACTOR_ID, rol: "tripulacion", email: "tripulacion@kintumed.local" },
      } as unknown as App.Locals,
    });

    expect(respuesta.status).toBe(302);
    expect(respuesta.headers.get("Location")).toBe("/pwa/atenciones");
  });

  it("informa la entrega ya registrada cuando el resumen de cierre no la pide", async () => {
    adaptadorFat.cargarFat.mockResolvedValue({
      ok: true,
      fat: { ...FAT_SINTETICA, estado: "entregada" },
    });
    adaptadorCierre.cargarResumenCierre.mockResolvedValue({
      ok: true,
      resumen: { estado: "entregada", faltantes: ["hito_regreso"] },
    });

    const respuesta = await renderDetalle(AtencionesDetallePage, "/pwa/atenciones", "tripulacion");
    const html = await respuesta.text();

    expect(html).toContain("La entrega y el receptor ya están registrados.");
    expect(html).not.toContain('id="entrega-enviar"');
  });

  it("no muestra la referencia KIN-017 en la entrada PWA", async () => {
    const respuesta = await container.renderToResponse(PwaIndexPage, {
      request: new Request("http://localhost:4321/pwa"),
      locals: {
        supabase: {},
        user: { id: ACTOR_ID, rol: "jefatura", email: "jefatura@kintumed.local" },
      } as unknown as App.Locals,
    });

    expect(await respuesta.text()).not.toContain("KIN-017");
  });

  it("muestra folio de solicitud, buscador y pestañas Activas/Cerradas/Todas en /pwa/atenciones", async () => {
    adaptadorFat.cargarAtencionesAsignadas.mockResolvedValueOnce({
      ok: true,
      atenciones: [
        { ...FAT_SINTETICA, numero: 10002, solicitudFolio: 10003, estado: "despachada" },
        { ...FAT_SINTETICA, id: "550e8400-e29b-41d4-a716-446655440099", numero: 10001, solicitudFolio: 10002, estado: "cerrada" },
      ],
    });
    const respuesta = await container.renderToResponse(AtencionesPage, {
      request: new Request("http://localhost:4321/pwa/atenciones"),
      locals: {
        supabase: {},
        user: { id: ACTOR_ID, rol: "tripulacion", email: "tripulacion@kintumed.local" },
      } as unknown as App.Locals,
    });
    const html = await respuesta.text();

    expect(html).toContain("N.º 10002");
    expect(html).toContain("Folio N.º 10003");
    expect(html).toContain("Buscar atención");
    expect(html).toContain("Activas (1)");
    expect(html).toContain("Cerradas (1)");
    expect(html).toContain("Todas (2)");
    expect(html).toContain('data-grupo-inicial="activas"');
  });
});
