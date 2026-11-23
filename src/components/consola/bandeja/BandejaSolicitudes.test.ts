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
};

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

  it("renderiza filas densas de 48 px con la etiqueta de estado como píldora del grupo", async () => {
    const html = await render();
    const fila = html.match(/<tr[^>]*data-testid="bandeja-fila-[^"]+"[^>]*>[\s\S]*?<\/tr>/)?.[0] ?? "";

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
});
