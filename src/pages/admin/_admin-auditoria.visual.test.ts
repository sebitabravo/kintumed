import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// KIN-029 (RF-17, CU-15): la página de auditoría muestra actor, fecha, resultado, recurso y acción
// paginados, con estado vacío y aviso para roles sin permiso. El adaptador de BD va mockeado.
const adaptador = vi.hoisted(() => ({
  cargarAuditoria: vi.fn(),
}));

vi.mock("@/lib/supabase/auditoria", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/auditoria")>();
  return { ...actual, cargarAuditoria: adaptador.cargarAuditoria };
});

import AuditoriaPage from "./auditoria.astro";

const JEFATURA = { id: "550e8400-e29b-41d4-a716-44665544000a", rol: "jefatura", email: "jefatura@kintumed.local" };
const OPERADORA = { id: "550e8400-e29b-41d4-a716-44665544000b", rol: "operadora", email: "operadora@kintumed.local" };

const FILAS = [
  {
    id: 42,
    accion: "acceso_denegado",
    recurso: "/admin",
    resultado: "rechazo",
    ocurridoEn: "2026-01-01T12:00:00.000Z",
    actor: { nombreVisible: "Operadora demo" },
  },
  {
    id: 41,
    accion: "login_bloqueado",
    recurso: null,
    resultado: "rechazo",
    ocurridoEn: "2026-01-01T11:59:00.000Z",
    actor: null,
  },
];

describe("página /admin/auditoria (KIN-029)", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarAuditoria.mockResolvedValue({ ok: true, filas: FILAS, total: 41 });
  });

  const render = (usuario: typeof JEFATURA | typeof OPERADORA | null, query = "") =>
    container.renderToString(AuditoriaPage, {
      request: new Request(`http://localhost:4321${query}`),
      locals: { supabase: {}, user: usuario } as unknown as App.Locals,
    });

  it("muestra la tabla paginada con actor, fecha, resultado, recurso y acción", async () => {
    const html = await render(JEFATURA);
    for (const columna of ["Actor", "Fecha", "Resultado", "Recurso", "Acción"]) {
      expect(html).toContain(columna);
    }
    expect(html).toContain("Operadora demo");
    expect(html).toContain("Acceso denegado");
    expect(html).toContain("Rechazado");
    expect(html).toContain("Inicio de sesión bloqueado");
    expect(html).toContain("Página 1 de 3");
    // Sin payload ni identificadores crudos: el cuerpo de la tabla no muestra UUID de actor.
    expect(html).not.toContain("payload");
    const cuerpoTabla = /<tbody[\s\S]*?<\/tbody>/.exec(html)?.[0] ?? "";
    expect(cuerpoTabla).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
    expect(cuerpoTabla).not.toBe("");
    expect(html).toContain("Sin cuenta asociada");
    expect(adaptador.cargarAuditoria).toHaveBeenCalledWith(expect.anything(), { pagina: 1, tamano: 20 });
  });

  it("muestra el estado vacío cuando no hay registros", async () => {
    adaptador.cargarAuditoria.mockResolvedValue({ ok: true, filas: [], total: 0 });
    const html = await render(JEFATURA);
    expect(html).toContain("Todavía no hay registros de auditoría");
    expect(html).not.toContain("Rechazado");
  });

  it("explica el motivo a un rol sin permiso en lugar de mostrar datos", async () => {
    const html = await render(OPERADORA);
    expect(html).toContain("no tiene permiso");
    expect(html).not.toContain("Operadora demo");
    expect(adaptador.cargarAuditoria).not.toHaveBeenCalled();
  });

  it("muestra un aviso genérico si la consulta falla", async () => {
    adaptador.cargarAuditoria.mockResolvedValue({ ok: false });
    const html = await render(JEFATURA);
    expect(html).toContain("No se pudo cargar");
    expect(html).not.toContain("Operadora demo");
  });
});
