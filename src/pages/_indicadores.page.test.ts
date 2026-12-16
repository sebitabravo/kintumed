import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const adaptador = vi.hoisted(() => ({
  cargarClavesKpi: vi.fn(),
  cargarDatosKpi: vi.fn(),
}));
vi.mock("@/lib/supabase/kpi", () => adaptador);

import IndicadoresPage from "./consola/indicadores.astro";

describe("página /consola/indicadores (KIN-026)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarClavesKpi.mockResolvedValue([
      { id: 4, codigo: "4", descripcion: "Traslado a otro centro", vigente: true },
      { id: 11, codigo: "11", descripcion: "Clave histórica inactiva", vigente: false },
    ]);
    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: {
        claves: [{ id: 4, codigo: "4", descripcion: "Traslado a otro centro" }],
        solicitudes: [
          { id: "00000000-0000-4000-8000-000000000001", claveId: 4, recibidaEn: "2026-10-10T10:00:00.000Z" },
        ],
        atenciones: [
          { id: "00000000-0000-4000-8000-000000000011", solicitudId: "00000000-0000-4000-8000-000000000001" },
        ],
        eventos: [
          {
            id: "e1",
            agregado: "atencion",
            agregadoId: "00000000-0000-4000-8000-000000000011",
            tipo: "hito_despacho",
            datos: null,
            origen: "web",
            ocurridoEn: "2026-10-10T10:15:00.000Z",
            recibidoEn: "2026-10-10T10:15:00.000Z",
          },
        ],
        exportaciones: [],
      },
    });
  });

  const render = (rol: string, query = "") =>
    container.renderToResponse(IndicadoresPage, {
      request: new Request(`http://localhost:4321/consola/indicadores${query}`),
      locals: {
        supabase: {},
        user: { id: "550e8400-e29b-41d4-a716-446655440001", rol, email: `${rol}@kintumed.local` },
      } as unknown as App.Locals,
    });

  it("muestra los 12 KPI y supresión RNF-12 a jefatura", async () => {
    const resp = await render("jefatura");
    const html = await resp.text();
    expect(resp.status).toBe(200);
    expect(resp.headers.get("Cache-Control")).toBe("private, no-store");
    expect(html).toContain("KPI-P1");
    expect(html).toContain("KPI-S6");
    expect(html).toContain("Oculto por privacidad");
    expect(html).not.toContain("PAC-");
  });

  it("compara cada período con el bloque anterior de igual duración y muestra la tendencia", async () => {
    const crearDatosDespacho = (minutos: number) => {
      const solicitudes = Array.from({ length: 10 }, (_, indice) => ({
        id: `00000000-0000-4000-8000-${String(indice + 1).padStart(12, "0")}`,
        claveId: 4,
        recibidaEn: "2026-12-01T10:00:00.000Z",
      }));
      const atenciones = solicitudes.map((solicitud, indice) => ({
        id: `00000000-0000-4000-8001-${String(indice + 1).padStart(12, "0")}`,
        solicitudId: solicitud.id,
      }));
      const eventos = atenciones.map((atencion, indice) => ({
        id: `despacho-${indice + 1}`,
        agregado: "atencion",
        agregadoId: atencion.id,
        tipo: "hito_despacho",
        datos: null,
        origen: "web",
        ocurridoEn: new Date(Date.parse("2026-12-01T10:00:00.000Z") + minutos * 60_000).toISOString(),
        recibidoEn: new Date(Date.parse("2026-12-01T10:00:00.000Z") + minutos * 60_000).toISOString(),
      }));
      return {
        claves: [{ id: 4, codigo: "4", descripcion: "Traslado a otro centro hospitalario", vigente: true }],
        solicitudes,
        atenciones,
        eventos,
        exportaciones: [],
      };
    };
    adaptador.cargarDatosKpi
      .mockResolvedValueOnce({ ok: true, datos: crearDatosDespacho(20) })
      .mockResolvedValueOnce({ ok: true, datos: crearDatosDespacho(25) });

    const resp = await render("jefatura");
    const html = await resp.text();
    const filaP5 = html.match(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*?>KPI-P5<[\s\S]*?<\/tr>/);

    expect(resp.status).toBe(200);
    expect(adaptador.cargarDatosKpi).toHaveBeenCalledTimes(2);
    expect(html).toContain("Comparación con el período anterior de igual duración");
    expect(html).toContain(">Tendencia</th>");
    expect(filaP5?.[0]).toContain("Mejora · P90 −5,0 min.");
  });

  it.each(["operadora", "gestor_cama", "tripulacion", "admin", "auditor"])(
    "deniega 403 a %s sin consultar la base",
    async (rol) => {
      const resp = await render(rol);
      const html = await resp.text();
      expect(resp.status).toBe(403);
      expect(html).toContain("Solo el rol de Jefatura puede consultar estos indicadores.");
      expect(adaptador.cargarClavesKpi).not.toHaveBeenCalled();
      expect(adaptador.cargarDatosKpi).not.toHaveBeenCalled();
    },
  );

  it("responde 400, conserva catálogo y selección en filtros, y muestra resumen de error", async () => {
    const resp = await render("jefatura", "?desde=2026-11-10&hasta=2026-10-01&claveId=4");
    const html = await resp.text();
    expect(resp.status).toBe(400);
    expect(adaptador.cargarClavesKpi).toHaveBeenCalledTimes(1);
    expect(adaptador.cargarDatosKpi).not.toHaveBeenCalled();
    expect(html).toContain("Revise los filtros:");
    expect(html).toMatch(/<a[^>]*href="#filtro-hasta"[^>]*class="[^"]*min-h-11/);
    expect(html).toMatch(/<input[^>]*id="filtro-hasta"[^>]*autofocus/);
    expect(html).toMatch(/<input[^>]*id="filtro-hasta"[^>]*aria-invalid="true"/);
    expect(html).toMatch(/<option[^>]*value="4"[^>]*selected/);
    expect(html).toContain("4 · Traslado a otro centro");
  });

  it("oculta claves con vigente false en el selector #filtro-claveId", async () => {
    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: {
        claves: [
          { id: 4, codigo: "4", descripcion: "Traslado a otro centro", vigente: true },
          { id: 11, codigo: "11", descripcion: "Clave histórica inactiva", vigente: false },
        ],
        solicitudes: [],
        atenciones: [],
        eventos: [],
        exportaciones: [],
      },
    });
    const resp = await render("jefatura");
    const html = await resp.text();
    expect(resp.status).toBe(200);
    expect(adaptador.cargarClavesKpi).toHaveBeenCalledTimes(1);
    const selectMatch = html.match(/<select[^>]*id="filtro-claveId"[\s\S]*?<\/select>/);
    expect(selectMatch).not.toBeNull();
    expect(selectMatch![0]).toContain("4 · Traslado a otro centro");
    expect(selectMatch![0]).not.toContain("Clave histórica inactiva");
  });

  it("muestra insignia 'Sin línea base' en KPI-P5 con datos de un solo mes", async () => {
    const solicitudes = Array.from({ length: 5 }, (_, i) => ({
      id: `00000000-0000-4000-8000-00000000000${i + 1}`,
      claveId: 4,
      recibidaEn: "2026-10-10T10:00:00.000Z",
    }));
    const atenciones = solicitudes.map((s, i) => ({
      id: `00000000-0000-4000-8000-00000000001${i + 1}`,
      solicitudId: s.id,
    }));
    const eventos = atenciones.map((a, i) => ({
      id: `e${i + 1}`,
      agregado: "atencion",
      agregadoId: a.id,
      tipo: "hito_despacho",
      datos: null,
      origen: "web",
      ocurridoEn: "2026-10-10T10:15:00.000Z",
      recibidoEn: "2026-10-10T10:15:00.000Z",
    }));
    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: {
        claves: [{ id: 4, codigo: "4", descripcion: "Traslado a otro centro", vigente: true }],
        solicitudes,
        atenciones,
        eventos,
        exportaciones: [],
      },
    });

    const resp = await render("jefatura");
    const html = await resp.text();
    expect(resp.status).toBe(200);
    const filaP5 = html.match(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*?>KPI-P5<[\s\S]*?<\/tr>/);
    expect(filaP5).not.toBeNull();
    expect(filaP5![0]).toContain("Sin línea base");
    expect(filaP5![0]).not.toContain("Sin medición");
  });

  it("etiqueta el filtro de clave como 'Clave de traslado' porque acota P1, P4, P5 y S4", async () => {
    const resp = await render("jefatura");
    const html = await resp.text();
    expect(html).toMatch(/<label[^>]*for="filtro-claveId"[^>]*>Clave de traslado<\/label>/);
    expect(html).not.toContain("Clave (KPI-P5)");
  });

  it("muestra KPI-S4 como informativo, sin insignia de cumplimiento, con seis hitos de 10 s", async () => {
    const solicitudes = [
      { id: "00000000-0000-4000-8000-000000000001", claveId: 4, recibidaEn: "2026-10-10T10:00:00.000Z" },
    ];
    const atenciones = [{ id: "00000000-0000-4000-8000-000000000011", solicitudId: solicitudes[0]!.id }];
    const eventos = Array.from({ length: 6 }, (_, i) => ({
      id: `pwa${i + 1}`,
      agregado: "atencion",
      agregadoId: atenciones[0]!.id,
      tipo: `hito_${["salida", "recepcion", "transporte", "llegada", "entrega", "regreso"][i]}`,
      datos: null,
      origen: "pwa",
      ocurridoEn: "2026-10-10T10:15:00.000Z",
      recibidoEn: "2026-10-10T10:15:10.000Z",
    }));
    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: {
        claves: [{ id: 4, codigo: "4", descripcion: "Traslado a otro centro", vigente: true }],
        solicitudes,
        atenciones,
        eventos,
        exportaciones: [],
      },
    });

    const resp = await render("jefatura");
    const html = await resp.text();
    expect(resp.status).toBe(200);
    const filaS4 = html.match(/<tr[^>]*>(?:(?!<\/tr>)[\s\S])*?>KPI-S4<[\s\S]*?<\/tr>/);
    expect(filaS4).not.toBeNull();
    expect(filaS4![0]).toContain("Informativo");
    expect(filaS4![0]).not.toMatch(/Cumple meta|Bajo meta/);
    expect(filaS4![0]).toContain("0 duplicados, p95 10 s");
    expect(filaS4![0]).toContain("el sistema no registra un evento de reconexión");
  });

  it("responde 500 con enlace Reintentar si falla cargarDatosKpi o cargarClavesKpi", async () => {
    adaptador.cargarDatosKpi.mockResolvedValue({ ok: false });
    const respDatos = await render("jefatura", "?desde=2026-10-01");
    const htmlDatos = await respDatos.text();
    expect(respDatos.status).toBe(500);
    expect(htmlDatos).toContain("No fue posible calcular los indicadores.");
    expect(htmlDatos).toMatch(/<a[^>]*href="\/consola\/indicadores\?desde=2026-10-01"[^>]*>Reintentar<\/a>/);

    adaptador.cargarClavesKpi.mockResolvedValue(null);
    const respClaves = await render("jefatura", "?hasta=2026-10-31");
    const htmlClaves = await respClaves.text();
    expect(respClaves.status).toBe(500);
    expect(htmlClaves).toContain("No fue posible calcular los indicadores.");
    expect(htmlClaves).toMatch(/<a[^>]*href="\/consola\/indicadores\?hasta=2026-10-31"[^>]*>Reintentar<\/a>/);
  });

  it("usa caption sr-only sin aria-labelledby duplicado y muestra 'Sin datos' en desglose P5", async () => {
    const solicitudes = Array.from({ length: 5 }, (_, i) => ({
      id: `00000000-0000-4000-8000-00000000000${i + 1}`,
      claveId: 4,
      recibidaEn: "2026-10-10T10:00:00.000Z",
    }));
    const atenciones = solicitudes.map((s, i) => ({
      id: `00000000-0000-4000-8000-00000000001${i + 1}`,
      solicitudId: s.id,
    }));
    const eventos = atenciones.map((a, i) => ({
      id: `e${i + 1}`,
      agregado: "atencion",
      agregadoId: a.id,
      tipo: "hito_despacho",
      datos: null,
      origen: "web",
      ocurridoEn: "2026-10-10T10:15:00.000Z",
      recibidoEn: "2026-10-10T10:15:00.000Z",
    }));
    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: {
        claves: [
          { id: 4, codigo: "4", descripcion: "Traslado a otro centro", vigente: true },
          { id: 5, codigo: "5", descripcion: "Clave sin despachos", vigente: true },
        ],
        solicitudes,
        atenciones,
        eventos,
        exportaciones: [],
      },
    });

    const resp = await render("jefatura");
    const html = await resp.text();
    expect(resp.status).toBe(200);
    expect(html).toMatch(
      /<caption[^>]*class="sr-only"[^>]*>Indicadores de proceso \(KPI-P1 a KPI-P6\)<\/caption>/,
    );
    expect(html).toMatch(
      /<caption[^>]*class="sr-only"[^>]*>Indicadores de servicio y calidad \(KPI-S1 a KPI-S6\)<\/caption>/,
    );
    expect(html).toMatch(
      /<caption[^>]*class="sr-only"[^>]*>Desglose KPI-P5 por clave de traslado<\/caption>/,
    );
    expect(html).not.toMatch(/<div[^>]*role="region"[^>]*aria-labelledby=/);
    expect(html).not.toMatch(/<table[^>]*aria-labelledby=/);
    expect(html).toContain(">Sin datos<");
    expect(html).not.toContain(">Sin dato<");
  });

  it("muestra estado vacío en desglose KPI-P5, grilla intermedia y cifras alineadas a la derecha", async () => {
    const resp = await render("jefatura");
    const html = await resp.text();
    expect(html).toContain("md:grid-cols-2 lg:grid-cols-3");
    expect(html).toContain("text-right");
    expect(html).toContain("focus-visible:-outline-offset-2");

    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: { claves: [], solicitudes: [], atenciones: [], eventos: [], exportaciones: [] },
    });
    const respVacia = await render("jefatura");
    const htmlVacio = await respVacia.text();
    expect(respVacia.status).toBe(200);
    expect(htmlVacio).toContain("Sin despachos por clave en el período");
    expect(htmlVacio.split("desglose-kpi-p5")[1]).not.toContain("<tbody");

    adaptador.cargarDatosKpi.mockResolvedValue({
      ok: true,
      datos: {
        claves: [{ id: 4, codigo: "4", descripcion: "Traslado a otro centro" }],
        solicitudes: [],
        atenciones: [],
        eventos: [],
        exportaciones: [],
      },
    });
    const respCatalogoSinDespachos = await render("jefatura");
    const htmlSinDespachos = await respCatalogoSinDespachos.text();
    expect(respCatalogoSinDespachos.status).toBe(200);
    expect(htmlSinDespachos).toContain("Sin despachos por clave en el período");
    expect(htmlSinDespachos.split("desglose-kpi-p5")[1]).not.toContain("<tbody");
  });

  it("separa cada dato en las vistas móviles de KPI y desglose con hairline", async () => {
    const resp = await render("jefatura");
    const html = await resp.text();
    const listasMovil = html.match(/<dl[^>]*divide-y divide-hairline/g) ?? [];

    expect(listasMovil.length).toBeGreaterThanOrEqual(3);
  });

  it("abre con la franja de resumen derivada de los KPI ya calculados", async () => {
    const extraer = (html: string, tile: string): string =>
      html.match(new RegExp(`data-tile="${tile}"[\\s\\S]*?text-heading-large[^>]*>([^<]+)<`))![1]!;

    const resp = await render("jefatura");
    const html = await resp.text();
    expect(resp.status).toBe(200);

    // El único evento es un despacho web: S4 queda informativo porque no hay muestra PWA.
    expect(extraer(html, "total")).toBe("12");
    expect(extraer(html, "cumplen-meta")).toBe("0");
    expect(extraer(html, "sin-linea-base-informativo")).toBe("1");
    expect(extraer(html, "fuente-externa")).toBe("7");
  });

  it("no repite la píldora «Fuente externa»: marca discreta en cada fila y explicación una sola vez", async () => {
    const resp = await render("jefatura");
    const html = await resp.text();

    // La píldora vieja (bg-brand-soft + píldora cuadrada) ya no pinta la marca de fuente externa.
    expect(html).not.toContain("bg-brand-soft text-ink");
    expect(html.split("«Fuente externa» señala indicadores")).toHaveLength(2);

    const marcas = html.match(/<span class="[^"]*text-muted[^"]*"[^>]*>[\s\S]{0,200}?Fuente externa<\/span>/g) ?? [];
    // 7 KPI externos × 2 vistas (escritorio y móvil).
    expect(marcas.length).toBe(14);
    for (const marca of marcas) {
      expect(marca).not.toContain("border");
      expect(marca).not.toContain("rounded-control");
    }
  });

  it("ordena la lectura: resumen, proceso, servicio y desglose KPI-P5", async () => {
    const resp = await render("jefatura");
    const html = await resp.text();
    const marcacadores = [
      "Resumen de los indicadores",
      "grupo-kpi-proceso",
      "grupo-kpi-servicio",
      "desglose-kpi-p5",
    ].map((marca) => html.indexOf(marca));

    expect(marcacadores.every((posicion) => posicion >= 0)).toBe(true);
    expect(marcacadores).toEqual([...marcacadores].sort((a, b) => a - b));
  });
});

