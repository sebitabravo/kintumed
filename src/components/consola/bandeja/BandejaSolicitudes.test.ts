import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import Bandeja, * as BandejaSolicitudes from "./BandejaSolicitudes";
import type { FilaBandeja } from "@/lib/solicitud/bandeja";

describe("mensajeEstadoVivo", () => {
  it("genera el texto visible del respaldo de 30 segundos", () => {
    expect(BandejaSolicitudes.mensajeEstadoVivo("inactivo")).toBe(
      "Actualización en vivo no disponible. La bandeja se actualiza cada 30 segundos.",
    );
  });
});

// Puerto visual Hanami (T4/S2, D-112): tabla densa de 48 px, filetes verticales adoptados de
// «rejilla-viva» y píldoras de estado con el acento del grupo.
const FILA: FilaBandeja = {
  id: "00000000-0000-4000-8000-0000000000a1",
  folio: 6001,
  pacienteCodigo: "PAC-0001",
  clave: "Clave demo sin cama",
  destino: "Recinto demo",
  recibidaEn: "2026-10-18T15:30:00.000Z",
  estado: "registrada",
  claveRequiereCama: false,
  suspensionPendiente: false,
};

describe("BandejaSolicitudes: aviso de suspensiones pendientes (CU-19)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  const render = (suspensiones: { id: string; folio: number }[]): Promise<string> =>
    container.renderToString(Bandeja as unknown as Parameters<typeof container.renderToString>[0], {
      props: { filas: [FILA], total: 1, pagina: 1, paginas: 1, consulta: "", rol: "operadora", suspensiones },
    });

  it("avisa a la operadora con el folio enlazado al detalle para suspender", async () => {
    const html = await render([{ id: "en-ruta", folio: 6003 }]);
    expect(html).toContain("1 traslado en ruta con un incidente que impide continuar");
    expect(html).toContain('href="/consola/solicitudes/en-ruta#suspender"');
    expect(html).toContain("Folio N.º 6003");
  });

  it("no muestra el aviso sin suspensiones pendientes", async () => {
    expect(await render([])).not.toContain("con un incidente que impide continuar");
  });
});

describe("BandejaSolicitudes: tabla de escritorio (T4/S2)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  const render = async (filas: FilaBandeja[] = [FILA]): Promise<string> =>
    // La isla es un componente Preact, no una fábrica Astro: se estrecha por su renderizador de servidor.
    container.renderToString(Bandeja as unknown as Parameters<typeof container.renderToString>[0], {
      props: {
        filas,
        total: filas.length,
        pagina: 1,
        paginas: 1,
        consulta: "propietario=operadora",
        rol: "operadora",
      },
    });

  // Extracción de la fila y sus celdas del HTML renderizado, compartida por los tests de abajo.
  const filaEscritorio = (html: string): string =>
    html.match(/<tr[^>]*data-testid="bandeja-fila-[^"]+"[^>]*>[\s\S]*?<\/tr>/)?.[0] ?? "";

  const celdasDeFila = (fila: string): string[] => fila.match(/<td[\s\S]*?<\/td>/g) ?? [];

  it("renderiza filas densas de 48 px con la etiqueta de estado como píldora del grupo", async () => {
    const html = await render();
    const fila = filaEscritorio(html);

    expect(fila).toContain("h-12");
    expect(fila).toContain("rounded-pill border");
    expect(fila).toContain("border-pending-accent bg-pending-background");
  });

  it("separa las columnas con filetes verticales de hairline (rejilla-viva)", async () => {
    const html = await render();

    expect(html).toMatch(/<th[^>]*class="[^"]*border-r border-hairline[^"]*last:border-r-0/);
    expect(html).toMatch(/<td[^>]*class="[^"]*border-r border-hairline[^"]*last:border-r-0/);
  });

  it("usa la tarjeta de tabla con sombra suave y resalta la fila al pasar el cursor", async () => {
    const html = await render();

    expect(html).toContain("rounded-surface sombra-suave border border-hairline bg-canvas");
    expect(html).toContain("hover:bg-brand-soft");
  });

  it("conserva las cifras tabulares en los datos de tiempo y el folio", async () => {
    const html = await render();

    expect(html).toContain("tabular-nums");
  });

  // Defecto en navegador (1440×900): la columna «Próxima acción» se aplasta (~30 px), «Programar
  // traslado» se parte en vertical y «Ver detalle»/«Ver historial» se apilan palabra a palabra;
  // la fila crece a ~100 px en vez de la densidad de 48 px de DESIGN.md (Tablas e inbox).
  // La celda deja nowrap para poder partirse en dos líneas a 1280 px sin
  // desbordar; los enlaces conservan nowrap porque nunca se parten por palabra.
  it("mantiene la próxima acción legible y los enlaces de detalle sin partidos de palabra", async () => {
    const html = await render();
    const fila = filaEscritorio(html);
    const celdas = celdasDeFila(fila);

    expect(fila).toContain("h-12");
    expect(celdas[6]).not.toContain("whitespace-nowrap");
    expect(celdas[6]).not.toContain("truncate");
    expect(celdas[7]).toMatch(/<a[^>]*class="[^"]*whitespace-nowrap[^"]*"[^>]*>\s*Ver detalle/);
    expect(celdas[7]).toMatch(/<a[^>]*class="[^"]*whitespace-nowrap[^"]*"[^>]*>\s*Ver historial/);
  });

  // Efecto secundario medido: con layout automático las columnas nowrap elevan el ancho
  // mínimo de la tabla (~1169 px) por sobre el contenedor (~1070 px a 1440) y la tarjeta con
  // overflow-hidden recorta «Detalle». La maqueta Hanami usa table al 100 %: se fija el ancho con
  // table-fixed + colgroup y se trunca con title en las columnas largas (Traslado, Recibida).
  it("fija la tabla al contenedor con colgroup de 8 columnas para no recortar la última", async () => {
    const html = await render();

    expect(html).toMatch(/<table[^>]*class="[^"]*table-fixed/);
    const colgroup = html.match(/<colgroup>[\s\S]*?<\/colgroup>/)?.[0] ?? "";
    expect(colgroup).toBeTruthy();
    expect(colgroup.match(/<col\b/g)?.length).toBe(8);
  });

  // Cero elipsis en cualquiera de las ocho columnas, en ningún ancho.
  it("no muestra elipsis en ninguna celda de la fila de escritorio", async () => {
    const html = await render();
    const fila = filaEscritorio(html);
    const celdas = celdasDeFila(fila);

    expect(celdas).toHaveLength(8);
    for (const celda of celdas) expect(celda).not.toContain("truncate");
  });

  // El colgroup se repagina por rango de viewport. A 1280 px las columnas
  // estrechas reciben sus mínimos de dos líneas y Traslado el mínimo de la clave nowrap; desde
  // 1408 px (contenedor estable en 1072 px) Tiempo, Estado, Propietario y Próxima acción vuelven a
  // una línea. Porcentajes del col de Traslado y Estado van con su mínimo exacto sobre 944 y 1072 px.
  it("repagina el colgroup con anchos por rango de viewport", async () => {
    const html = await render();
    const colgroup = html.match(/<colgroup>[\s\S]*?<\/colgroup>/)?.[0] ?? "";
    const cols = [...colgroup.matchAll(/<col\b[^>]*class="([^"]*)"/g)].map((col) => col[1]);

    expect(cols).toHaveLength(8);
    expect(cols[1]).toContain("min-[1408px]:w-[21.5%]"); // Traslado: clave nowrap completa
    expect(cols[4]).toContain("min-[1408px]:w-[14.9%]"); // Estado: píldora en una línea
    expect(cols[6]).toContain("min-[1408px]:w-[15.4%]"); // Próxima acción en una línea
  });

  // Nada de elipsis por carácter en datos operativos (Traslado, Recibida, Detalle).
  // Traslado muestra la clave en una línea (nowrap lo exige el e2e) y el recinto debajo con
  // envoltura normal; los title conservan el texto íntegro para el tooltip.
  it("no trunca por carácter Traslado, Recibida ni Detalle y conserva clave y recinto completos", async () => {
    const html = await render();
    const fila = filaEscritorio(html);
    const celdas = celdasDeFila(fila);

    expect(celdas[1]).not.toContain("truncate"); // Traslado
    expect(celdas[2]).not.toContain("truncate"); // Recibida
    expect(celdas[7]).not.toContain("truncate"); // Detalle
    expect(celdas[1]).toContain('title="Clave demo sin cama"');
    expect(celdas[1]).toContain('title="Recinto demo"');
    expect(celdas[1]).toMatch(/<span class="[^"]*whitespace-nowrap[^"]*"[^>]*>\s*Clave demo sin cama/);
    expect(celdas[1]).toMatch(/<span class="[^"]*text-caption[^"]*text-muted[^"]*"[^>]*>\s*Recinto demo/);
  });

  // La fecha arriba y la hora abajo, legibles en dos líneas del mismo <time>.
  it("muestra la fecha y la hora en líneas separadas del mismo time", async () => {
    const html = await render();
    const fila = filaEscritorio(html);
    const recibida = celdasDeFila(fila)[2] ?? "";

    expect(recibida).toMatch(/<time\b[^>]*datetime="2026-10-18T15:30:00\.000Z"[^>]*>/);
    const lineas = recibida.match(/<span class="block[^"]*"[^>]*>\s*([^<]+?)\s*<\/span>/g) ?? [];
    expect(lineas.length).toBe(2);
    expect(lineas[0]).toContain("18-10-26");
    expect(lineas[1]).toContain("12:30");
  });

  it("permite que la clave larga se envuelva dentro de la tarjeta", async () => {
    const html = await render([{ ...FILA, clave: "Traslado a otro centro hospitalario" }]);
    const tarjeta = html.split('<ul class="grid gap-3 md:grid-cols-2 xl:hidden">')[1] ?? "";
    expect(tarjeta).toMatch(/class="block break-words text-ink">Traslado a otro centro hospitalario/);
  });

  it("comparte línea los enlaces de detalle y los apila en dos líneas desde 1408 px", async () => {
    const html = await render();
    const fila = filaEscritorio(html);
    const detalle = celdasDeFila(fila)[7] ?? "";

    expect(detalle).toMatch(/<div class="flex flex-nowrap gap-2 min-\[1408px\]:flex-col min-\[1408px\]:items-start">\s*<a/);
    expect(detalle).toContain("min-h-11");
    expect(detalle).not.toContain("min-[1408px]:min-h-0!");
    expect(detalle).toMatch(/<a[^>]*class="[^"]*whitespace-nowrap[^"]*"[^>]*>\s*Ver detalle/);
  });

  // Refinamiento visual (port Hanami): la fila de escritorio entra con retardo escalonado corto
  // (movimiento base, pausa ma + stagger por fila con tope en la 12); solo transform y opacity.
  it("aplica el escalonado de entrada a las filas de la tabla de escritorio", async () => {
    const html = await render();

    expect(filaEscritorio(html)).toContain("fila-escalonada");
    expect(html).toMatch(/--fila-indice:0/);
  });

  it("remata el escalonado en la fila 6 con retardo máximo ≈ 200 ms", async () => {
    // Tras el diagnóstico ref3 (captura a mitad del escalonado), el tope baja a 6 filas y el
    // retardo se satura en ~200 ms para que 20 filas no tarden más de media página en aparecer.
    const muchas: FilaBandeja[] = Array.from({ length: 13 }, (_, indice) => ({
      ...FILA,
      id: `00000000-0000-4000-8000-0000000000${String(indice).padStart(2, "0")}`,
      folio: 6100 + indice,
    }));
    const html = await render(muchas);

    expect(html).toMatch(/--fila-indice:5/);
    expect(html).not.toMatch(/--fila-indice:6/);
  });

  // La región con la tabla recibe el estado de carga accesible (aria-busy al filtrar).
  it("nombra la región de la bandeja para marcarla como ocupada al filtrar", async () => {
    expect(await render()).toMatch(
      /<section[^>]*id="bandeja-solicitudes"[^>]*aria-labelledby="bandeja-titulo-lista"/,
    );
  });
});
