import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it } from "vitest";
import NuevaSolicitudPage from "./consola/solicitudes/nueva.astro";

// Datos sintéticos de prueba, deliberadamente ajenos a los catálogos reales para no confundir al
// guard anti-hardcodeo de KIN-008.
const FILAS: Record<string, unknown[]> = {
  clave_traslado: [
    { id: 30001, descripcion: "Prioridad demo uno" },
    { id: 30002, descripcion: "Prioridad demo dos" },
  ],
  via_ingreso: [
    { id: 30003, nombre: "Canal demo alfa" },
    { id: 30004, nombre: "Canal demo beta" },
  ],
  servicio: [{ id: 30005, nombre: "Servicio demo alfa" }],
  recinto: [{ id: 30006, nombre: "Recinto demo alfa" }],
  tipo_movil: [{ id: 30007, nombre: "Móvil demo alfa" }],
};

const crearSupabaseFalso = (filas: Record<string, unknown[]>) => {
  const consulta = (tabla: string) => {
    const resultado = { data: filas[tabla] ?? [], error: null };
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.order = () => builder;
    builder.then = (resolver: (valor: unknown) => unknown, rechazar?: (motivo: unknown) => unknown) =>
      Promise.resolve(resultado).then(resolver, rechazar);
    return builder;
  };

  return { from: (tabla: string) => consulta(tabla) };
};

const OPERADORA = { id: "usr-op", rol: "operadora", email: "operadora@kintumed.local" };

describe("nueva.astro (alta de solicitud, KIN-007)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    // La isla Preact se renderiza en SSR dentro del contenedor: hay que registrar su renderer.
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  const renderizar = async (usuario: unknown, filas = FILAS): Promise<string> =>
    container.renderToString(NuevaSolicitudPage, {
      request: new Request("http://localhost:4321/consola/solicitudes/nueva"),
      locals: { supabase: crearSupabaseFalso(filas), user: usuario } as unknown as App.Locals,
    });

  it("como operadora muestra el formulario con los campos del alta y las opciones de catálogo", async () => {
    const html = await renderizar(OPERADORA);

    expect(html).toContain("<form");
    for (const etiqueta of [
      "Código sintético del paciente",
      "Edad sintética (opcional)",
      "Previsión sintética (opcional)",
      "Registro diferido (origen en papel)",
      "Clave de traslado",
      "Vía de ingreso",
      "Servicio de origen",
      "Sala o cama de origen",
      "Recinto de destino",
      "Tipo de móvil requerido",
      "Observaciones",
    ]) {
      expect(html, etiqueta).toContain(etiqueta);
    }
    for (const opcion of [
      "Prioridad demo uno",
      "Prioridad demo dos",
      "Canal demo alfa",
      "Servicio demo alfa",
      "Recinto demo alfa",
      "Móvil demo alfa",
    ]) {
      expect(html, opcion).toContain(opcion);
    }
    expect(html).toContain("Registrar solicitud");
  });

  it("no ofrece el formulario a un rol ajeno (el alta es de la operadora)", async () => {
    const html = await renderizar({ id: "usr-gc", rol: "gestor_cama", email: "gestor@kintumed.local" });

    expect(html).not.toContain("<form");
    expect(html).toContain("Solo la operadora puede registrar solicitudes");
  });

  it("avisa cuando no hay servicios cargados en el entorno", async () => {
    const html = await renderizar(OPERADORA, { ...FILAS, servicio: [] });

    expect(html).toContain("No hay servicios cargados en este entorno");
  });

  it("aplica tokens de diseño y descripciones accesibles a los errores de campo", async () => {
    const html = await renderizar(OPERADORA);
    const htmlSinColorTema = html.replace(
      /<meta name="theme-color" content="#[0-9a-fA-F]{3,8}">/,
      "",
    );
    const clasesProhibidas = new RegExp(
      [
        "(?:slate-|emerald-|amber-|red-|cyan-|green-|blue-",
        "|text-sm|text-xs|rounded-md|rounded-lg|shadow-",
        "|#[0-9a-fA-F]{3,8}\\b)",
      ].join(""),
    );

    expect(htmlSinColorTema).not.toMatch(clasesProhibidas);
    expect(html).toContain("text-heading-large");
    expect(html).toContain("min-h-11");
    expect(html).toContain("text-base");
    expect(html).toContain("rounded-control");
    expect(html).toContain("focus-visible:ring-2");
    expect(html).toContain("focus-visible:ring-focus");
    expect(html).toContain('aria-describedby="pacienteCodigo-error"');
    expect(html).toContain('aria-describedby="edad-ayuda edad-error"');
    expect(html).toContain('aria-describedby="claveId-error"');
    expect(html).toContain('aria-describedby="registroDiferido-ayuda"');
    expect(html).toContain("Se conserva la hora de");
  });
});
