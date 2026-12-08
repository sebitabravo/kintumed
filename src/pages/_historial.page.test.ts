import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const adaptador = vi.hoisted(() => ({ cargarHistorialSolicitud: vi.fn(), insertarAuditoria: vi.fn() }));
vi.mock("@/lib/supabase/historial", () => adaptador);
vi.mock("@/lib/supabase/admin", () => ({
  crearClienteAdmin: () => ({
    from: (tabla: string) => {
      expect(tabla).toBe("auditoria_acceso");
      return { insert: adaptador.insertarAuditoria };
    },
  }),
}));

import HistorialPage from "./consola/historial/[id].astro";

const ID = "550e8400-e29b-41d4-a716-446655440000";
const ACTOR_ID = "550e8400-e29b-41d4-a716-446655440001";
const VIEWER_ID = "550e8400-e29b-41d4-a716-446655440002";
const CARGADO = {
  solicitud: {
    id: ID,
    folio: 6001,
    estado: "registrada" as const,
    recibidaEn: "2026-10-20T12:00:00.000Z",
    clave: "Clave demo",
    destino: "Recinto demo",
  },
  entradas: [
    {
      ocurridoEn: "2026-10-20T12:00:00.000Z",
      recibidoEn: "2026-10-20T12:00:01.000Z",
      actor: ACTOR_ID,
      hito: "Registro de la solicitud",
      resultado: "Registrada",
      detalle: null,
    },
  ],
  estadoReconstruido: "registrada" as const,
};

describe("historial /consola/historial/[id] (KIN-012)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarHistorialSolicitud.mockResolvedValue({ ok: true, historial: CARGADO });
    adaptador.insertarAuditoria.mockResolvedValue({ error: null });
  });

  const render = (rol: string, id = ID) =>
    container.renderToResponse(HistorialPage, {
      request: new Request(`http://localhost:4321/consola/historial/${id}`),
      params: { id },
      locals: {
        supabase: {},
        user: { id: VIEWER_ID, rol, email: `${rol}@kintumed.local` },
      } as unknown as App.Locals,
    });

  it.each(["operadora", "gestor_cama", "jefatura", "admin", "auditor"])("permite la lectura a %s", async (rol) => {
    const respuesta = await render(rol);
    const html = await respuesta.text();

    expect(respuesta.status).toBe(200);
    expect(html).toContain("N.º 6001");
    expect(html).not.toContain(ACTOR_ID);
    expect(html).toContain("Participante 1");
    expect(html).toContain("Registro de la solicitud");
    expect(html).toContain("Ocurrido:");
    expect(html).toContain("Recibido:");
    expect(html).toContain("20-10-2026");
    expect(html).toContain("Solo lectura");
    expect(respuesta.headers.get("Cache-Control")).toBe("private, no-store");
    expect(adaptador.cargarHistorialSolicitud).toHaveBeenCalledWith({}, ID);
    expect(adaptador.insertarAuditoria).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        usuario_id: VIEWER_ID,
        accion: "consulta_historial",
        recurso: `/consola/historial/${ID}`,
        resultado: "exito",
      }),
    );
  });

  it("deniega a tripulación antes de consultar", async () => {
    const rol = "tripulacion";
    const respuesta = await render(rol);
    const html = await respuesta.text();

    expect(respuesta.status).toBe(403);
    expect(html).toContain(
      "Esta pantalla está disponible para operadora, gestor de cama, jefatura, administración y auditoría.",
    );
    expect(adaptador.cargarHistorialSolicitud).not.toHaveBeenCalled();
    expect(adaptador.insertarAuditoria).not.toHaveBeenCalled();
  });

  it("devuelve 404 para un UUID inválido sin consultar el adaptador", async () => {
    const respuesta = await render("jefatura", "no-es-uuid");

    expect(respuesta.status).toBe(404);
    expect(adaptador.cargarHistorialSolicitud).not.toHaveBeenCalled();
    expect(adaptador.insertarAuditoria).not.toHaveBeenCalled();
  });

  it("devuelve 404 cuando no existe la solicitud", async () => {
    adaptador.cargarHistorialSolicitud.mockResolvedValue({ ok: false, motivo: "no_encontrada" });
    const respuesta = await render("jefatura");

    expect(respuesta.status).toBe(404);
    expect(await respuesta.text()).toContain("No se encontró la solicitud.");
    expect(adaptador.insertarAuditoria).not.toHaveBeenCalled();
  });

  it("responde con error y oculta el historial si no puede registrar la consulta", async () => {
    adaptador.insertarAuditoria.mockResolvedValueOnce({ error: { message: "Servicio de auditoría no disponible" } });

    const respuesta = await render("jefatura");
    expect(respuesta.status).toBe(500);
    const html = await respuesta.text();
    expect(html).toContain("Reintentar");
    expect(html).not.toContain("N.º 6001");
  });

  it("devuelve error de carga sin exponer un historial parcial", async () => {
    adaptador.cargarHistorialSolicitud.mockResolvedValue({ ok: false, motivo: "error" });
    const respuesta = await render("jefatura");
    const html = await respuesta.text();

    expect(respuesta.status).toBe(500);
    expect(adaptador.insertarAuditoria).not.toHaveBeenCalled();
    expect(html).toContain("Reintentar");
    expect(html).not.toContain("Operadora Sintética");
    const enlaceReintentar = html.match(
      /<a href="\/consola\/historial\/[^"]+"[^>]*>\s*Reintentar\s*<\/a>/,
    )?.[0];
    expect(enlaceReintentar).toContain("focus-visible:ring-2");
  });

  it("muestra discrepancia de estado y no imprime UUID ni datos crudos", async () => {
    adaptador.cargarHistorialSolicitud.mockResolvedValue({
      ok: true,
      historial: {
        ...CARGADO,
        solicitud: { ...CARGADO.solicitud, estado: "programada" },
        entradas: CARGADO.entradas,
      },
    });
    const html = await (await render("auditor")).text();

    expect(html).toContain("Estado reconstruido");
    expect(html).toContain("El estado reconstruido no coincide");
    expect(html).not.toContain(ACTOR_ID);
    expect(html).toContain("Participante 1");
  });

  it("identifica participantes de forma consistente y presenta los textos del evento como datos", async () => {
    const entrada = CARGADO.entradas[0]!;
    adaptador.cargarHistorialSolicitud.mockResolvedValue({
      ok: true,
      historial: { ...CARGADO, entradas: [
        entrada,
        { ...entrada, actor: "otro", detalle: "<strong>Recinto de prueba</strong>" },
        entrada,
        { ...entrada, actor: "—" },
      ] },
    });

    const html = await (await render("operadora")).text();
    expect(html.match(/Participante 1/g)).toHaveLength(2);
    expect(html.match(/Participante 2/g)).toHaveLength(1);
    expect(html).toContain("Sin participante registrado");
    expect(html).toContain("&lt;strong&gt;Recinto de prueba&lt;/strong&gt;");
    expect(html).not.toContain("<strong>Recinto de prueba</strong>");
  });

  it("muestra vacío cuando no hay entradas", async () => {
    adaptador.cargarHistorialSolicitud.mockResolvedValue({
      ok: true,
      historial: { ...CARGADO, entradas: [], estadoReconstruido: null },
    });
    const html = await (await render("jefatura")).text();

    expect(html).toContain("No hay eventos registrados.");
  });
});
