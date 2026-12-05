import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import FranjaCifras from "./FranjaCifrasBandeja.astro";
import type { FilaBandeja } from "@/lib/solicitud/bandeja";

// Franja de cifras resumen: TileMetrica con valores derivados solo de los datos que ya trae la
// bandeja (total del servidor y filas de la página visible), sin consultas nuevas.
const fila = (estado: FilaBandeja["estado"], folio: number): FilaBandeja => ({
  id: `00000000-0000-4000-8000-00000000${String(folio).padStart(4, "0")}`,
  folio,
  pacienteCodigo: "PAC-0001",
  clave: "Clave demo sin cama",
  destino: "Recinto demo",
  recibidaEn: "2026-10-18T15:30:00.000Z",
  estado,
  claveRequiereCama: false,
  suspensionPendiente: false,
});

describe("FranjaCifrasBandeja", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("deriva las cifras del total y de las filas visibles", async () => {
    const html = await container.renderToString(FranjaCifras, {
      props: {
        filas: [
          fila("registrada", 1),
          fila("en_gestion_cama", 2),
          fila("programada", 3),
          fila("suspendida", 4),
          fila("despachada", 5),
        ],
        total: 47,
      },
    });

    expect(html).toContain("Solicitudes</p>");
    expect(html).toContain("Pendientes</p>");
    expect(html).toContain("Programadas</p>");
    expect(html).toContain("Suspendidas o rechazadas</p>");
    expect(html).toContain(">47</p>");
    expect(html).toContain(">2</p>"); // pendiente: registrada + en_gestion_cama
    expect(html).toContain(">1</p>", ); // programada
  });

  it("declara qué abarca el conteo por página sin inventar datos", async () => {
    const html = await container.renderToString(FranjaCifras, {
      props: { filas: [fila("registrada", 1)], total: 21 },
    });

    expect(html).toContain("En esta página");
    expect(html).toContain("Con los filtros aplicados");
  });

  it("usa tiles con cifras tabulares sobre superficie de tarjeta", async () => {
    const html = await container.renderToString(FranjaCifras, {
      props: { filas: [], total: 0 },
    });

    expect(html).toContain("tabular-nums");
    expect(html).toContain("rounded-surface");
  });

  it("alinea la franja al punto de quiebre de la barra: cuatro tiles en línea desde 1280 px", async () => {
    const html = await container.renderToString(FranjaCifras, {
      props: { filas: [], total: 0 },
    });

    expect(html).toContain("min-[1280px]:grid-cols-4");
    expect(html).not.toContain("min-[1408px]");
  });

  it("muestra ceros reales cuando no hay filas en la página", async () => {
    const html = await container.renderToString(FranjaCifras, {
      props: { filas: [], total: 0 },
    });

    expect(html).toContain(">0</p>");
  });
});
