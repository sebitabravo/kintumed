import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import CamaIndexPage from "./consola/cama/index.astro";
import CamaDetailPage from "./consola/cama/[id].astro";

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
const OPERADORA = { id: "usr-op", rol: "operadora", email: "operadora@kintumed.local" };

describe("páginas de gestión de cama (KIN-009)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  const renderIndex = (user: unknown, filas = FILAS) =>
    container.renderToString(CamaIndexPage, {
      request: new Request("http://localhost:4321/consola/cama"),
      locals: { supabase: crearSupabaseFalso(filas), user } as unknown as App.Locals,
    });

  const renderDetail = (user: unknown, filas = FILAS, id = SOLICITUD_ID) =>
    container.renderToResponse(CamaDetailPage, {
      request: new Request(`http://localhost:4321/consola/cama/${id}`),
      params: { id },
      locals: { supabase: crearSupabaseFalso(filas), user } as unknown as App.Locals,
    });

  it("no entrega datos a personas que no sean gestoras de cama", async () => {
    const html = await renderIndex(OPERADORA);

    expect(html).toContain("Esta pantalla es para la gestión de camas.");
    expect(html).not.toContain("6001");
  });

  it("lista solicitudes con folio, datos de catálogo, buscador y enlace al detalle", async () => {
    const html = await renderIndex(GESTOR);

    expect(html).toContain("Gestión de cama");
    expect(html).toContain("6001");
    expect(html).toContain("Clave demo alfa");
    expect(html).toContain("Recinto demo solicitado");
    expect(html).toContain("Filtrar solicitudes en espera");
    expect(html).toContain("data-cama-fila");
    expect(html).toContain(`/consola/cama/${SOLICITUD_ID}`);
  });

  it("expone una tabla etiquetada en escritorio y los mismos datos como pares en móvil", async () => {
    const html = await renderIndex(GESTOR);

    expect(html).toContain("<caption");
    expect(html).toContain('scope="col"');
    expect(html).toContain(">N.º 6001</td>");
    expect(html).toContain("Folio N.º 6001");
    expect(html.match(/Clave demo alfa/g)).toHaveLength(2);
    expect(html.match(/Recinto demo solicitado/g)).toHaveLength(2);
    expect(html.match(/En gestión de cama/g)).toHaveLength(2);
    expect(html.match(/<time[^>]*tabular-nums/g)).toHaveLength(2);
  });

  it("usa el wrapper responsive compartido para escritorio y móvil", async () => {
    const html = await renderIndex(GESTOR);

    expect(html).toContain('data-vista-adaptable="escritorio"');
    expect(html).toContain('data-vista-adaptable="movil"');
  });

  it("separa cada dato de las tarjetas móviles con hairline sin barra bajo la cabecera", async () => {
    const html = await renderIndex(GESTOR);
    const movil = html.split('data-vista-adaptable="movil"')[1] ?? "";

    expect(movil).toContain("divide-y divide-hairline");
    expect(movil).toContain("<dt");
    expect(movil).toContain("text-muted");
    expect(movil).toContain("border-t border-hairline");
    expect(movil).not.toMatch(/<span class="[^"]*border-b[^"]*">\s*<span[^>]*>\s*Folio N\.º/);
  });

  it("evita que la fecha de escritorio se envuelva", async () => {
    const html = await renderIndex(GESTOR);
    const clasesTime = [...html.matchAll(/<time class="([^"]*)"/g)].map((coincidencia) => coincidencia[1]);

    expect(clasesTime[0]).toContain("whitespace-nowrap");
    expect(clasesTime[1]).not.toContain("whitespace-nowrap");
  });

  it("muestra un estado vacío cuando no hay solicitudes", async () => {
    const html = await renderIndex(GESTOR, { ...FILAS, solicitud_traslado: [] });

    expect(html).toContain("No hay solicitudes en gestión de cama.");
  });

  it("muestra los intentos con etiquetas y acciones solo para solicitudes en gestión de cama", async () => {
    const activa = await (await renderDetail(GESTOR)).text();
    expect(activa.match(/<time[^>]*tabular-nums/g)).toHaveLength(2);
    expect(activa).toContain("Clave demo alfa");
    expect(activa).toContain("Recinto demo solicitado");
    expect(activa).toContain("En gestión de cama");
    expect(activa).toContain("Aceptada");
    expect(activa).toContain("Enfermera de turno");
    expect(activa).toContain("FormularioIntentoCama");
    expect(activa).toContain("SuspenderPorCupo");
    expect(activa).not.toContain("en_gestion_cama");

    const cerrada = await (await renderDetail(GESTOR, {
      ...FILAS,
      solicitud_traslado: [{ ...SOLICITUD, estado: "programada" }],
    })).text();
    expect(cerrada).toContain("Programada");
    expect(cerrada).not.toContain("FormularioIntentoCama");
    expect(cerrada).not.toContain("SuspenderPorCupo");
  });

  it("devuelve 404 para un identificador desconocido", async () => {
    const response = await renderDetail(GESTOR, { ...FILAS, solicitud_traslado: [] });

    expect(response.status).toBe(404);
    expect(await response.text()).toContain("No se encontró la solicitud.");
  });

  it("devuelve 404 sin consultar la base cuando el identificador no es un UUID", async () => {
    const response = await renderDetail(GESTOR, FILAS, "no-es-uuid");

    expect(response.status).toBe(404);
    expect(await response.text()).toContain("No se encontró la solicitud.");
  });
});
