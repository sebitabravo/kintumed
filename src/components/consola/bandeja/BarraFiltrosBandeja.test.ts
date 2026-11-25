import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import BarraFiltros from "./BarraFiltrosBandeja.astro";
import {
  opcionesPropietario,
  propietarioPorDefecto,
  type CampoBandeja,
  type ErrorBandeja,
  type FiltrosBandeja,
} from "@/lib/solicitud/bandeja";
import type { ClaveOpcion } from "@/lib/supabase/bandeja";

// Refinamiento visual de la bandeja (port Hanami): barra compacta con buscador, Estado y Clave
// visibles, y el resto de los filtros en un disclosure «Más filtros» que nunca esconde un filtro
// activo. El envío sigue siendo GET con los mismos nombres de campo y textos literales.
const CLAVES: ClaveOpcion[] = [
  { id: 6, descripcion: "Clave demo sin cama", requiereCama: false, vigente: true },
];

const FILTROS_BASE: FiltrosBandeja = { q: "", propietario: "operadora", pagina: 1 };

let container: AstroContainer;

const montar = async (
  props: { valorQ?: string; filtros?: FiltrosBandeja | null; errores?: ErrorBandeja[] } = {},
) => {
  const html = await container.renderToString(BarraFiltros, {
    props: {
      valorQ: props.valorQ ?? "",
      filtros: props.filtros === undefined ? FILTROS_BASE : props.filtros,
      errores: props.errores ?? [],
      claves: CLAVES,
      opciones: opcionesPropietario("operadora"),
      propietarioElegido: props.filtros?.propietario ?? propietarioPorDefecto("operadora"),
      propietarioBase: propietarioPorDefecto("operadora"),
    },
  });
  return html;
};

describe("BarraFiltrosBandeja", () => {
  beforeAll(async () => {
    container = await AstroContainer.create();
  });

  it("conserva el envío GET con los seis filtros y el buscador, con sus nombres de campo", async () => {
    const html = await montar();

    const formulario = html.match(/<form[^>]*data-filtros-bandeja[^>]*>/)?.[0] ?? "";
    expect(formulario).toContain('method="get"');
    expect(formulario).toContain('action="/consola/solicitudes"');

    for (const nombre of ["q", "estado", "clave", "tipoMovil", "propietario", "desde", "hasta"]) {
      expect(html).toContain(`id="filtro-${nombre}"`);
      expect(html).toContain(`name="${nombre}"`);
      expect(html).toContain(`for="filtro-${nombre}"`);
    }
  });

  it("mantiene los objetivos táctiles de 44 px y el foco visible en cada control", async () => {
    const html = await montar();

    expect(html.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(8);
    expect(html.match(/rounded-control border border-input-border/g)?.length).toBe(7);
  });

  it("conserva los textos literales de etiquetas, opciones y ayuda", async () => {
    const html = await montar();

    for (const texto of [
      "Buscar",
      "Estado",
      "Clave",
      "Tipo de móvil requerido",
      "Propietario",
      "Recibida desde",
      "Recibida hasta",
      "Folio o código sintético (PAC-0000). Nunca nombre ni RUT.",
      "Todos los estados",
      "Todas las claves",
      "Todos los tipos de móvil",
      "Filtrar",
      "Filtrando…",
      "Limpiar filtros",
    ]) {
      expect(html).toContain(texto);
    }
  });

  it("mantiene el disclosure «Más filtros» cerrado cuando no hay filtro avanzado activo", async () => {
    const html = await montar();

    expect(html).toContain("Más filtros");
    expect(html).not.toMatch(/<details[^>]*\sopen[\s>]/);
  });

  it("muestra el responsable aplicado en el resumen de los filtros avanzados", async () => {
    const html = await montar();
    expect(html.match(/<summary[^>]*>[\s\S]*?<\/summary>/)?.[0]).toContain("Propietario: Operadora");
  });

  it("abre el disclosure cuando un filtro avanzado trae valor (tipo de móvil, desde o hasta)", async () => {
    const conTipo = await montar({
      filtros: { ...FILTROS_BASE, tipoMovil: "BAS" },
    });
    expect(conTipo).toMatch(/<details[^>]*\sopen[\s>]/);

    const conDesde = await montar({
      filtros: { ...FILTROS_BASE, desde: "2026-10-01" },
    });
    expect(conDesde).toMatch(/<details[^>]*\sopen[\s>]/);

    const conHasta = await montar({
      filtros: { ...FILTROS_BASE, hasta: "2026-10-31" },
    });
    expect(conHasta).toMatch(/<details[^>]*\sopen[\s>]/);
  });

  it("abre el disclosure cuando la propiedad elegida difiere del default del rol", async () => {
    const html = await montar({
      filtros: { ...FILTROS_BASE, propietario: "gestor_cama" },
    });

    expect(html).toMatch(/<details[^>]*\sopen[\s>]/);
  });

  it("abre el disclosure cuando un filtro avanzado trae un error de validación", async () => {
    const html = await montar({
      filtros: null,
      errores: [{ campo: "desde" as CampoBandeja, mensaje: "La fecha desde no es válida." }],
    });

    expect(html).toMatch(/<details[^>]*\sopen[\s>]/);
    expect(html).toContain("La fecha desde no es válida.");
  });

  it("deja «Limpiar filtros» dentro del disclosure y «Filtrar» en la barra", async () => {
    const html = await montar();

    const detalle = html.indexOf("<details");
    const limpiar = html.indexOf("Limpiar filtros");
    const filtrar = html.match(/<button[^>]*data-envio-spinner[^>]*>[\s\S]*?Filtrar/);
    expect(detalle).toBeGreaterThanOrEqual(0);
    expect(limpiar).toBeGreaterThan(detalle);
    expect(filtrar).toBeTruthy();
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>/);
  });

  it("coloca la ayuda de búsqueda después de las acciones para alinear los campos", async () => {
    const html = await montar();
    const ayuda = html.indexOf('id="ayuda-q"');
    expect(ayuda).toBeGreaterThan(html.indexOf('type="submit"'));
    expect(html).toContain('aria-describedby="ayuda-q"');
  });

  it("asocia los errores de campo con aria-invalid y aria-describedby", async () => {
    const html = await montar({
      errores: [{ campo: "q" as CampoBandeja, mensaje: "La búsqueda no es válida." }],
    });

    expect(html).toMatch(/<input[^>]*aria-invalid="true"[^>]*>/);
    expect(html).toContain("error-q");
    expect(html).toContain("La búsqueda no es válida.");
  });

  // Refinamiento P1 (crítica visual): el panel de «Más filtros» va en flujo y empuja el contenido
  // en todos los anchos; nada de posicionamiento absoluto que lo superponga a la franja de cifras.
  it("coloca el panel de filtros avanzados en flujo, sin posicionamiento absoluto", async () => {
    const html = await montar();

    expect(html).not.toMatch(/class="[^"]*\babsolute/);
    expect(html).not.toContain("top-full");
    expect(html).toMatch(
      /<div id="filtros-avanzados"[^>]*class="[^"]*\bmt-3 grid\b/,
    );
  });
});
