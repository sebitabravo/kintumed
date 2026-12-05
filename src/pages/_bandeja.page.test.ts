import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import BandejaPage from "./consola/solicitudes/index.astro";

const SOLICITUD_ID = "550e8400-e29b-41d4-a716-446655440000";
const PACIENTE_ID = "550e8400-e29b-41d4-a716-446655440010";

type Tablas = Record<string, Array<Record<string, unknown>>>;

const FILAS_BASE: Tablas = {
  solicitud_traslado: [
    {
      id: SOLICITUD_ID,
      folio: 6001,
      paciente_id: PACIENTE_ID,
      clave_id: 6,
      destino_solicitado_id: 30002,
      tipo_movil_req_id: 9001,
      recibida_en: "2026-10-18T15:30:00.000Z",
      estado: "registrada",
    },
  ],
  clave_traslado: [
    { id: 4, descripcion: "Clave cama", requiere_cama: true, vigente: true },
    { id: 6, descripcion: "Clave sin cama", requiere_cama: false, vigente: true },
    { id: 11, descripcion: "Clave histórica inactiva", requiere_cama: false, vigente: false },
  ],
  tipo_movil: [
    { id: 9001, codigo: "ATS" },
    { id: 9002, codigo: "BAS" },
    { id: 9003, codigo: "AVA" },
  ],
  recinto: [{ id: 30002, nombre: "Recinto demo" }],
  paciente: [{ id: PACIENTE_ID, codigo_sintetico: "PAC-0001" }],
};

const crearSupabaseFalso = (tablas: Tablas, errores: Record<string, string> = {}) => {
  const from = (tabla: string) => {
    const filtros: Array<(fila: Record<string, unknown>) => boolean> = [];
    let orden: string | null = null;
    let rango: [number, number] | null = null;
    let contar = false;
    const builder: Record<string, unknown> = {};
    builder.select = (_columnas: string, opciones?: { count?: string }) => {
      contar = opciones?.count === "exact";
      return builder;
    };
    builder.eq = (campo: string, valor: unknown) => {
      filtros.push((fila) => fila[campo] === valor);
      return builder;
    };
    builder.in = (campo: string, valores: readonly unknown[]) => {
      filtros.push((fila) => valores.includes(fila[campo]));
      return builder;
    };
    builder.gte = (campo: string, valor: string) => {
      filtros.push((fila) => String(fila[campo]) >= valor);
      return builder;
    };
    builder.lt = (campo: string, valor: string) => {
      filtros.push((fila) => String(fila[campo]) < valor);
      return builder;
    };
    builder.order = (campo: string) => {
      orden = campo;
      return builder;
    };
    builder.range = (desde: number, hasta: number) => {
      rango = [desde, hasta];
      return builder;
    };
    const resolver = () => {
      if (errores[tabla]) return { data: null, error: { message: errores[tabla] }, count: null };
      let data = [...(tablas[tabla] ?? [])];
      for (const filtro of filtros) data = data.filter(filtro);
      if (orden) {
        data.sort((a, b) => {
          const aValor = a[orden!];
          const bValor = b[orden!];
          if (typeof aValor === "number" && typeof bValor === "number") return aValor - bValor;
          return String(aValor ?? "").localeCompare(String(bValor ?? ""));
        });
      }
      const total = data.length;
      if (rango) data = data.slice(rango[0], rango[1] + 1);
      return { data, error: null, count: contar ? total : null };
    };
    builder.maybeSingle = async () => ({ data: resolver().data?.[0] ?? null, error: null });
    builder.then = (resolverPromesa: (valor: unknown) => unknown, rechazar?: (error: unknown) => unknown) =>
      Promise.resolve(resolver()).then(resolverPromesa, rechazar);
    return builder;
  };
  return { from };
};

describe("bandeja /consola/solicitudes (KIN-011)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  const render = async (
    rol: string,
    opciones: { tablas?: Tablas; errores?: Record<string, string>; ruta?: string } = {},
  ) => {
    const respuesta = await container.renderToResponse(BandejaPage, {
      request: new Request(`http://localhost:4321${opciones.ruta ?? "/consola/solicitudes"}`),
      locals: {
        supabase: crearSupabaseFalso(opciones.tablas ?? FILAS_BASE, opciones.errores),
        user: { id: "u1", rol, email: `${rol}@kintumed.local` },
      } as unknown as App.Locals,
    });
    return { respuesta, html: await respuesta.text() };
  };

  it("muestra la bandeja de la operadora con propietario y próxima acción", async () => {
    const { respuesta, html } = await render("operadora");
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("Cache-Control")).toContain("no-store");
    expect(html).toContain("Bandeja de solicitudes");
    expect(html).toContain("6001");
    expect(html).toContain("PAC-0001");
    expect(html).toContain("Clave sin cama");
    expect(html).toContain("Recinto demo");
    expect(html).toContain("Registrada");
    expect(html).toContain("Operadora");
    expect(html).toContain("Programar traslado");
    expect(html).toContain("Ver detalle de la solicitud 6001");
    expect(html).toContain('aria-label="Ver historial de la solicitud 6001"');
    expect(html).toContain(`/consola/historial/${SOLICITUD_ID}`);
    expect(html).not.toContain(">en_gestion_cama<");
    expect(html).not.toContain("Clave histórica inactiva");
  });

  it("el gestor ve solo su cola y abre la gestión de cama", async () => {
    const { html } = await render("gestor_cama", {
      tablas: {
        ...FILAS_BASE,
        solicitud_traslado: [
          { ...FILAS_BASE.solicitud_traslado[0], id: "id-cama", folio: 6002, estado: "en_gestion_cama" },
          FILAS_BASE.solicitud_traslado[0],
        ],
      },
    });
    expect(html).toContain("6002");
    expect(html).not.toContain("6001");
    expect(html).toContain("Gestión de cama");
    expect(html).toContain("Gestionar cama");
    expect(html).toContain("/consola/cama/id-cama");
    expect(html).toContain('aria-label="Ver historial de la solicitud 6002"');
    expect(html).toContain("/consola/historial/id-cama");
  });

  it.each(["cerrada", "rechazada"] as const)(
    "muestra los estados terminales %s sin propietario ni acción pendiente",
    async (estado) => {
      const { html } = await render("jefatura", {
        tablas: {
          ...FILAS_BASE,
          solicitud_traslado: [
            { ...FILAS_BASE.solicitud_traslado[0], id: `id-${estado}`, folio: 6002, estado },
          ],
        },
      });

      expect(html).toContain("No aplica");
      expect(html).toContain("Sin acción pendiente");
      expect(html).not.toContain("Sin propietario");
      expect(html).not.toContain("Sin próxima acción");
    },
  );

  describe("aviso de suspensiones pendientes (CU-19, flujo alterno)", () => {
    const EN_RUTA_ID = "id-en-ruta";
    const AVISO = "1 traslado en ruta con un incidente que impide continuar";
    const TABLAS_CON_SUSPENSION: Tablas = {
      ...FILAS_BASE,
      solicitud_traslado: [
        ...FILAS_BASE.solicitud_traslado,
        { ...FILAS_BASE.solicitud_traslado[0], id: EN_RUTA_ID, folio: 6003, estado: "en_curso" },
      ],
      evento: [{ agregado: "solicitud_traslado", tipo: "suspension_solicitada", agregado_id: EN_RUTA_ID }],
    };

    it("avisa a la operadora con el folio enlazado al detalle, con cualquier filtro", async () => {
      const { respuesta, html } = await render("operadora", {
        tablas: TABLAS_CON_SUSPENSION,
        ruta: "/consola/solicitudes?propietario=todas&q=6003",
      });
      expect(respuesta.status).toBe(200);
      expect(html).toContain(AVISO);
      expect(html).toContain(`href="/consola/solicitudes/${EN_RUTA_ID}#suspender"`);
      expect(html).toContain("Folio N.º 6003");
    });

    it("no aparece sin suspensiones pendientes", async () => {
      const { html } = await render("operadora");
      expect(html).not.toContain("con un incidente que impide continuar");
    });

    it.each(["jefatura", "gestor_cama"] as const)("no aparece para el rol %s", async (rol) => {
      const { html } = await render(rol, { tablas: TABLAS_CON_SUSPENSION });
      expect(html).not.toContain("con un incidente que impide continuar");
    });

    it("si falla la consulta, oculta el aviso y la bandeja sigue visible", async () => {
      const { respuesta, html } = await render("operadora", {
        tablas: TABLAS_CON_SUSPENSION,
        errores: { evento: "boom" },
      });
      expect(respuesta.status).toBe(200);
      expect(html).toContain("Bandeja de solicitudes");
      expect(html).toContain("6001");
      expect(html).not.toContain("con un incidente que impide continuar");
    });
  });

  it("la jefatura ve todo en solo lectura", async () => {
    const { html } = await render("jefatura");
    expect(html).toContain("6001");
    expect(html).toContain("Su rol es de solo lectura");
    expect(html).toContain('aria-label="Ver historial de la solicitud 6001"');
    expect(html).toContain(`/consola/historial/${SOLICITUD_ID}`);
    expect(html).toContain("Ver historial");
  });

  it.each(["operadora", "gestor_cama", "jefatura", "admin", "auditor"] as const)(
    "%s puede abrir el historial desde la bandeja",
    async (rol) => {
      const solicitudId = rol === "gestor_cama" ? "solicitud-gestor" : SOLICITUD_ID;
      const folio = rol === "gestor_cama" ? 6002 : 6001;
      const tablas = rol === "gestor_cama"
        ? {
            ...FILAS_BASE,
            solicitud_traslado: [
              {
                ...FILAS_BASE.solicitud_traslado[0],
                id: solicitudId,
                folio,
                estado: "en_gestion_cama",
              },
            ],
          }
        : FILAS_BASE;
      const { html } = await render(rol, { tablas });

      expect(html).toContain(`aria-label="Ver historial de la solicitud ${folio}"`);
      expect(html).toContain(`/consola/historial/${solicitudId}`);
    },
  );

  it("no entrega la bandeja a tripulación", async () => {
    const { html } = await render("tripulacion");
    expect(html).toContain("Esta bandeja es para");
    expect(html).not.toContain("6001");
  });

  it("rechaza identidad, limpia el campo y no consulta la lista", async () => {
    const { respuesta, html } = await render("operadora", {
      ruta: "/consola/solicitudes?q=00.000.000-0",
    });
    expect(respuesta.status).toBe(400);
    expect(html).toContain("No se busca por nombre ni RUT");
    expect(html).not.toContain("00.000.000-0");
    expect(html).not.toContain("6001");
  });

  it("busca por código sintético", async () => {
    const { html } = await render("operadora", { ruta: "/consola/solicitudes?q=PAC-0001" });
    expect(html).toContain("6001");
    expect(html).toContain("PAC-0001");
  });

  it("presenta y conserva el filtro de tipo de móvil requerido", async () => {
    const { html } = await render("jefatura", {
      ruta: "/consola/solicitudes?tipoMovil=ATS",
    });

    expect(html).toContain('id="filtro-tipoMovil"');
    expect(html).toContain('name="tipoMovil"');
    expect(html).toMatch(/<option value="ATS"[^>]*selected[^>]*>ATS<\/option>/);
    expect(html).toContain("tipoMovil=ATS");
  });

  it("muestra el estado vacío", async () => {
    const { html } = await render("operadora", {
      tablas: { ...FILAS_BASE, solicitud_traslado: [] },
    });
    expect(html).toContain("No hay solicitudes con estos filtros.");
  });

  it("indica cómo ampliar la búsqueda cuando no hay filas en la primera página", async () => {
    const { html } = await render("operadora", {
      tablas: { ...FILAS_BASE, solicitud_traslado: [] },
    });
    expect(html).toContain("Revise los filtros o límpielos para ver todas las solicitudes de su rol.");
  });

  it("muestra el error de carga con reintento", async () => {
    const { html } = await render("operadora", { errores: { clave_traslado: "boom" } });
    expect(html).toContain("No se pudo cargar la bandeja. Intente nuevamente.");
    expect(html).toContain("Reintentar");
  });

  it("pagina de a 20 y conserva los filtros en el enlace", async () => {
    const filas = Array.from({ length: 21 }, (_, indice) => ({
      ...FILAS_BASE.solicitud_traslado[0],
      id: `id-${indice + 1}`,
      folio: 7000 + indice,
    }));
    const { html } = await render("operadora", {
      ruta: "/consola/solicitudes?propietario=operadora",
      tablas: { ...FILAS_BASE, solicitud_traslado: filas },
    });
    expect(html).toContain("Página 1 de 2");
    expect(html).toContain("propietario=operadora");
    expect(html).toContain("pagina=2");
  });

  it("no anuncia una página fuera de rango como si existiera", async () => {
    const filas = Array.from({ length: 21 }, (_, indice) => ({
      ...FILAS_BASE.solicitud_traslado[0],
      id: `id-${indice + 1}`,
      folio: 7000 + indice,
    }));
    const { html } = await render("operadora", {
      ruta: "/consola/solicitudes?pagina=3",
      tablas: { ...FILAS_BASE, solicitud_traslado: filas },
    });
    expect(html).toContain("No hay solicitudes en esta página.");
    expect(html).toContain("Volver a la primera página");
    expect(html).not.toContain("Página 3 de 2");
  });

  it("separa cada dato de las tarjetas móviles con hairline sin barra bajo la cabecera", async () => {
    const { html } = await render("operadora");
    const tarjeta = html.match(/<li[^>]*data-testid="bandeja-fila-[^"]+"[^>]*>[\s\S]*?<\/li>/)?.[0] ?? "";

    expect(tarjeta).toContain('class="mt-3 divide-y divide-hairline text-base"');
    expect(tarjeta).toContain("text-muted");
    expect(tarjeta).toContain("border-t border-hairline");
    expect(tarjeta).not.toMatch(/<div class="[^"]*border-b[^"]*">\s*<p[^>]*>\s*Solicitud 6001/);
  });
});
