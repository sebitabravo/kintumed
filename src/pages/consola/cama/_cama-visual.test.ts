import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import CamaIndexPage from "./index.astro";
import CamaDetailPage from "./[id].astro";

// Port visual Hanami (T5/S2 y S4, D-112): estructura y vocabulario publicado, sin cambios de
// comportamiento. Los asserts de datos y reglas de negocio siguen en src/pages/_cama.page.test.ts.

const SOLICITUD_ID = "550e8400-e29b-41d4-a716-446655440000";
const SOLICITUD = {
  id: SOLICITUD_ID,
  folio: 6001,
  recibida_en: "2026-10-18T15:30:00.000Z",
  clave_id: 30001,
  destino_solicitado_id: 30002,
  estado: "en_gestion_cama",
};

const FILAS: Record<string, unknown[]> = {
  solicitud_traslado: [SOLICITUD],
  clave_traslado: [{ id: 30001, descripcion: "Clave demo alfa" }],
  recinto: [
    { id: 30002, nombre: "Recinto demo solicitado" },
    { id: 30003, nombre: "Recinto demo intento" },
  ],
  intento_cama: [
    {
      id: "550e8400-e29b-41d4-a716-446655440001",
      solicitud_id: SOLICITUD_ID,
      consultado_en: "2026-10-18T16:00:00.000Z",
      recinto_id: 30003,
      resultado: "aceptada",
      receptor_cargo: "Enfermera de turno",
    },
  ],
};

const crearSupabaseFalso = (filas: Record<string, unknown[]>) => ({
  from(tabla: string) {
    const filtros: Array<[string, unknown]> = [];
    let orden: string | undefined;
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = (campo: string, valor: unknown) => {
      filtros.push([campo, valor]);
      return builder;
    };
    builder.order = (campo: string) => {
      orden = campo;
      return builder;
    };
    const resolver = () => {
      let data = [...(filas[tabla] ?? [])] as Array<Record<string, unknown>>;
      for (const [campo, valor] of filtros) data = data.filter((fila) => fila[campo] === valor);
      if (orden) data.sort((a, b) => String(a[orden!] ?? "").localeCompare(String(b[orden!] ?? "")));
      return { data, error: null };
    };
    builder.maybeSingle = async () => ({ ...resolver(), data: resolver().data[0] ?? null });
    builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(resolver()).then(resolve, reject);
    return builder;
  },
});

const GESTOR = { id: "usr-gc", rol: "gestor_cama", email: "gestor@kintumed.local" };

describe("port visual Hanami de gestión y detalle de cama (T5)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  const renderIndex = () =>
    container.renderToString(CamaIndexPage, {
      request: new Request("http://localhost:4321/consola/cama"),
      locals: { supabase: crearSupabaseFalso(FILAS), user: GESTOR } as unknown as App.Locals,
    });

  const renderDetail = () =>
    container.renderToString(CamaDetailPage, {
      request: new Request(`http://localhost:4321/consola/cama/${SOLICITUD_ID}`),
      params: { id: SOLICITUD_ID },
      locals: { supabase: crearSupabaseFalso(FILAS), user: GESTOR } as unknown as App.Locals,
    });

  it("la entrada de la vista se escalona en bloques Hanami (S4)", async () => {
    const indice = await renderIndex();
    expect(indice).toContain('class="bloque bloque-3"');
    expect(indice).toContain("bloque bloque-4");

    const detalle = await renderDetail();
    expect(detalle).toContain('class="bloque bloque-3"');
  });

  it("la tabla de escritorio es densa de 48 px con sombra suave y fila remarcada con brand soft", async () => {
    const html = await renderIndex();
    const escritorio = html.split('data-vista-adaptable="escritorio"')[1] ?? "";
    // Solo la lista móvil: el diálogo de inactividad de la consola (D-133) va después y usa sus propios botones.
    const movil = (html.split('data-vista-adaptable="movil"')[1] ?? "").split("<dialog")[0];

    expect(escritorio).toContain("sombra-suave");
    expect(escritorio).toContain("h-12 align-middle");
    expect(escritorio).toContain("hover:bg-brand-soft");
    expect(movil).not.toContain("hover:bg-brand-soft");
  });

  it("el enlace Abrir usa el vocabulario ENLACE publicado", async () => {
    const html = await renderIndex();
    const escritorio = html.split('data-vista-adaptable="escritorio"')[1] ?? "";

    expect(escritorio).toContain("text-brand-strong underline-offset-4");
  });

  // Defecto en navegador (1440×900): la columna «Folio» se aplasta y «N.º 6001» se parte en dos
  // líneas, creciendo la fila por sobre los 48 px de FILA_TABLA (DESIGN.md, Tablas e inbox).
  it("mantiene el folio en una sola línea en la tabla de escritorio", async () => {
    const html = await renderIndex();
    const escritorio = html.split('data-vista-adaptable="escritorio"')[1] ?? "";

    expect(escritorio).toMatch(/<td class="[^"]*whitespace-nowrap[^"]*">\s*N\.º 6001</);
  });

  it("los datos de la solicitud usan dl con filetes hairline", async () => {
    const detalle = await renderDetail();
    const datos = detalle.split('aria-label="Datos de la solicitud"')[1] ?? "";

    expect(datos).toContain("<dl");
    expect(datos).toContain("<dt");
    expect(datos).toContain("border-t border-hairline");
  });

  it("la pildora de resultado del intento delimita con el acento de su grupo", async () => {
    const detalle = await renderDetail();

    expect(detalle).toContain("border-finished-accent");
    expect(detalle).toContain("border-pending-accent");
  });
});
