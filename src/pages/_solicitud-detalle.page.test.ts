import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import SolicitudDetallePage from "./consola/solicitudes/[id].astro";

const SOLICITUD_ID = "550e8400-e29b-41d4-a716-446655440000";
const OPERADORA = { id: "usr-op", rol: "operadora", email: "operadora@kintumed.local" };
const GESTOR = { id: "usr-gc", rol: "gestor_cama", email: "gestor@kintumed.local" };

type Filas = Record<string, unknown[]>;

const FILAS: Filas = {
  solicitud_traslado: [
    {
      id: SOLICITUD_ID,
      folio: 6001,
      recibida_en: "2026-10-18T15:30:00.000Z",
      clave_id: 6,
      destino_solicitado_id: 30002,
      estado: "registrada",
      programada_para: null,
    },
  ],
  clave_traslado: [{ id: 6, descripcion: "Clave demo sin cama", requiere_cama: false }],
  recinto: [{ id: 30002, nombre: "Recinto demo solicitado" }],
  motivo_rechazo: [
    { id: 2, nombre: "Cupo no disponible", exige_clave_con_cama: false, exige_observacion: true },
    { id: 1, nombre: "Motivo sintético A", exige_clave_con_cama: false, exige_observacion: false },
    { id: 3, nombre: "Motivo sintético solo cama", exige_clave_con_cama: true, exige_observacion: true },
  ],
  evento: [
        {
          agregado: "solicitud_traslado",
          agregado_id: SOLICITUD_ID,
          tipo: "rechazar",
          datos: { motivo_rechazo_id: 2, observacion: "Sin disponibilidad" },
        },
      ],
};

const conClave = (claveId: number, extra: Record<string, unknown> = {}): Filas => ({
  ...FILAS,
  solicitud_traslado: [{ ...(FILAS.solicitud_traslado[0] as Record<string, unknown>), clave_id: claveId, ...extra }],
  clave_traslado: [
    {
      id: claveId,
      descripcion: claveId === 4 ? "Clave demo de cama" : "Clave demo sin cama",
      requiere_cama: claveId === 4,
    },
  ],
});

/** Supabase falso con las cadenas que usa la página: select, eq, order, limit, maybeSingle y error. */
const crearSupabaseFalso = (filas: Filas, error: unknown = null) => {
  const consultas: string[] = [];
  const selecciones: Array<{ tabla: string; columnas: string }> = [];
  const ordenes: Array<{ tabla: string; campo: string; ascendente: boolean }> = [];
  return {
    consultas,
    selecciones,
    ordenes,
    from(tabla: string) {
      consultas.push(tabla);
      const filtros: Array<[string, unknown]> = [];
      let orden: string | undefined;
      let ordenAscendente = true;
      let limite: number | undefined;
      const builder: Record<string, unknown> = {};
      builder.select = (columnas: string) => {
        selecciones.push({ tabla, columnas });
        return builder;
      };
      builder.eq = (campo: string, valor: unknown) => {
        filtros.push([campo, valor]);
        return builder;
      };
      builder.order = (campo: string, opciones?: { ascending?: boolean }) => {
        orden = campo;
        ordenAscendente = opciones?.ascending ?? true;
        ordenes.push({ tabla, campo, ascendente: ordenAscendente });
        return builder;
      };
      builder.limit = (maximo: number) => {
        limite = maximo;
        return builder;
      };
      const resolver = () => {
        if (error) return { data: null, error };
        let data = [...(filas[tabla] ?? [])] as Array<Record<string, unknown>>;
        for (const [campo, valor] of filtros) data = data.filter((fila) => fila[campo] === valor);
        if (orden) {
          data.sort((a, b) => {
            const comparacion = String(a[orden!] ?? "").localeCompare(String(b[orden!] ?? ""));
            return ordenAscendente ? comparacion : -comparacion;
          });
        }
        if (limite !== undefined) data = data.slice(0, limite);
        return { data, error: null };
      };
      builder.maybeSingle = async () => {
        const { data, error: fallo } = resolver();
        return { data: Array.isArray(data) ? (data[0] ?? null) : null, error: fallo };
      };
      builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(resolver()).then(resolve, reject);
      return builder;
    },
  };
};

describe("detalle de solicitud para la operadora (KIN-010)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  const render = (user: unknown, filas: Filas = FILAS, id = SOLICITUD_ID, error: unknown = null) => {
    const supabase = crearSupabaseFalso(filas, error);
    const renderizado = container.renderToResponse(SolicitudDetallePage, {
      request: new Request(`http://localhost:4321/consola/solicitudes/${id}`),
      params: { id },
      locals: { supabase, user } as unknown as App.Locals,
    });
    return { supabase, renderizado };
  };

  it("no entrega datos ni consulta la base a quien no sea operadora", async () => {
    const { supabase, renderizado } = render(GESTOR);

    expect(await (await renderizado).text()).toContain("Esta pantalla es para la operadora de solicitudes.");
    expect(supabase.consultas).toEqual([]);
  });

  it("muestra los datos de la solicitud con la etiqueta del estado y la clave del catálogo", async () => {
    const texto = await (await render(OPERADORA).renderizado).text();

    expect(texto).toContain("Detalle de solicitud");
    expect(texto).toContain("6001");
    expect(texto).toContain("Clave demo sin cama");
    expect(texto).toContain("Recinto demo solicitado");
    expect(texto).toContain("Estado: Registrada");
    expect(texto).not.toContain("registrada: Registrada");
  });

  it("muestra en el detalle cuando una solicitud fue digitalizada desde papel", async () => {
    const { supabase, renderizado } = render(OPERADORA, conClave(6, { registro_diferido: true }));
    const texto = await (await renderizado).text();

    expect(supabase.selecciones).toContainEqual(expect.objectContaining({
      tabla: "solicitud_traslado",
      columnas: expect.stringContaining("registro_diferido"),
    }));
    expect(texto).toContain("Registro diferido (origen en papel)");
  });

  it("ofrece el catálogo para rechazar y las acciones según la clave", async () => {
    const { supabase, renderizado } = render(OPERADORA, conClave(6));
    const sinCama = await (await renderizado).text();
    expect(sinCama).toContain("Evaluar la solicitud");
    expect(sinCama).toContain("Programar traslado");
    expect(sinCama).toContain("Rechazar solicitud");
    expect(sinCama).toContain("&quot;motivosRechazo&quot;");
    expect(sinCama).toContain("&quot;Motivo sintético A&quot;");
    expect(sinCama).toContain("&quot;exigeObservacion&quot;");
    expect(sinCama).not.toContain("Motivo sintético solo cama");
    expect(supabase.consultas).toContain("motivo_rechazo");
    expect(supabase.selecciones).toContainEqual({
      tabla: "motivo_rechazo",
      columnas: "id,nombre,exige_clave_con_cama,exige_observacion",
    });
    expect(supabase.selecciones).toContainEqual({
      tabla: "clave_traslado",
      columnas: "id, descripcion, requiere_cama",
    });
    expect(supabase.ordenes).toContainEqual({ tabla: "motivo_rechazo", campo: "id", ascendente: true });
    const catalogProps = sinCama.indexOf("&quot;motivosRechazo&quot;");
    expect(sinCama.indexOf("Motivo sintético A", catalogProps)).toBeLessThan(
      sinCama.indexOf("Cupo no disponible", catalogProps),
    );
    expect(sinCama).not.toContain("Evaluar factibilidad");

    const conCamaDeCama = await (await render(OPERADORA, conClave(4)).renderizado).text();
    expect(conCamaDeCama).toContain("Evaluar factibilidad");
    expect(conCamaDeCama).toContain("Rechazar solicitud");
    expect(conCamaDeCama).toContain("Motivo sintético solo cama");
    expect(conCamaDeCama).not.toContain("Programar traslado");
  });

  describe("aviso de suspensión por incidente y último evento (CU-19)", () => {
    const EN_RUTA: Filas = {
      ...FILAS,
      solicitud_traslado: [{ ...(FILAS.solicitud_traslado[0] as Record<string, unknown>), estado: "en_curso" }],
      tipo_incidente: [{ id: 3, nombre: "Vía cortada sintética" }],
      evento: [
        ...FILAS.evento,
        {
          agregado: "solicitud_traslado",
          agregado_id: SOLICITUD_ID,
          tipo: "suspension_solicitada",
          datos: { incidenteId: "00000000-0000-4000-8000-000000000001", tipoIncidenteId: 3 },
        },
      ],
    };

    it("avisa con el tipo de incidente y un enlace para suspender", async () => {
      const texto = await (await render(OPERADORA, EN_RUTA).renderizado).text();
      expect(texto).toContain("Un incidente en ruta impide continuar el traslado (Vía cortada sintética)");
      expect(texto).toContain('href="#suspender"');
    });

    it("lee los últimos eventos con un único orden: recibido_en descendente", async () => {
      const { supabase, renderizado } = render(OPERADORA, EN_RUTA);
      await (await renderizado).text();
      const ordenes = supabase.ordenes.filter((orden) => orden.tabla === "evento");
      expect(ordenes.length).toBeGreaterThan(0);
      expect(ordenes.every((orden) => orden.campo === "recibido_en" && !orden.ascendente)).toBe(true);
    });

    it("muestra el error de carga si falla el catálogo de incidentes", async () => {
      const supabase = crearSupabaseFalso(EN_RUTA);
      const desde = supabase.from;
      Object.assign(supabase, {
        from: (tabla: string) =>
          tabla === "tipo_incidente"
            ? { select: () => ({ order: () => Promise.resolve({ data: null, error: { message: "boom" } }) }) }
            : desde(tabla),
      });
      const respuesta = await container.renderToResponse(SolicitudDetallePage, {
        request: new Request(`http://localhost:4321/consola/solicitudes/${SOLICITUD_ID}`),
        params: { id: SOLICITUD_ID },
        locals: { supabase, user: OPERADORA } as unknown as App.Locals,
      });
      const texto = await respuesta.text();
      expect(texto).toContain("No se pudo cargar la solicitud. Intente nuevamente.");
      expect(texto).not.toContain("Un incidente en ruta impide continuar");
    });
  });

  it("no ofrece el panel cuando la solicitud ya se resolvió", async () => {
    const programada = await (
      await render(OPERADORA, conClave(6, { estado: "programada", programada_para: "2026-10-22T17:00:00.000Z" }))
        .renderizado
    ).text();

    expect(programada).toContain("Estado: Programada");
    expect(programada).toContain("Programada para:");
    expect(programada).not.toContain("Evaluar la solicitud");
  });

  it("muestra el motivo del rechazo y ninguna acción", async () => {
    const rechazada = await (
      await render(OPERADORA, conClave(6, { estado: "rechazada" })).renderizado
    ).text();

    expect(rechazada).toContain("Estado: Rechazada");
    expect(rechazada).toContain("Motivo del rechazo: Cupo no disponible");
    expect(rechazada).toContain("Observación: Sin disponibilidad");
    expect(rechazada).not.toContain("Evaluar la solicitud");
  });

  it("devuelve 404 sin consultar la base cuando el identificador no es un UUID", async () => {
    const { supabase, renderizado } = render(OPERADORA, FILAS, "no-es-uuid");

    expect((await renderizado).status).toBe(404);
    expect(supabase.consultas).toEqual([]);
  });

  it("devuelve 404 cuando la solicitud no existe", async () => {
    const respuesta = await render(OPERADORA, { ...FILAS, solicitud_traslado: [] }).renderizado;

    expect(respuesta.status).toBe(404);
    expect(await respuesta.text()).toContain("No se encontró la solicitud.");
  });

  it("avisa cuando la consulta falla, sin dejar el panel de evaluación", async () => {
    const respuesta = await render(OPERADORA, FILAS, SOLICITUD_ID, { message: "boom" }).renderizado;

    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(texto).toContain("No se pudo cargar la solicitud. Intente nuevamente.");
    expect(texto).not.toContain("Evaluar la solicitud");
  });
});
