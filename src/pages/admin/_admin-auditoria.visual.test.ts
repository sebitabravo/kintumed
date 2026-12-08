import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// KIN-029 (RF-17, CU-15): la página de auditoría muestra actor, fecha, resultado, recurso y acción
// paginados, con estado vacío y aviso para roles sin permiso. El adaptador de BD va mockeado.
const adaptador = vi.hoisted(() => ({
  cargarAuditoria: vi.fn(),
  cargarActoresAuditoria: vi.fn(),
}));

vi.mock("@/lib/supabase/auditoria", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/auditoria")>();
  return {
    ...actual,
    cargarAuditoria: adaptador.cargarAuditoria,
    cargarActoresAuditoria: adaptador.cargarActoresAuditoria,
  };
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
    adaptador.cargarActoresAuditoria.mockResolvedValue([]);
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

  it("ofrece usuario, resultado y fechas con etiquetas asociadas y nombres visibles", async () => {
    adaptador.cargarActoresAuditoria.mockResolvedValue([
      { id: "00000000-0000-4000-8000-000000000001", nombre: "Operadora demo" },
    ]);
    const html = await render(JEFATURA);
    for (const campo of ["usuario", "resultado", "desde", "hasta"]) {
      expect(html).toContain("for=\"filtro-" + campo + "\"");
    }
    expect(html).toContain("Todos los usuarios");
    expect(html).toMatch(/<option[^>]*>Operadora demo<\/option>/);
    expect(html).toContain("Solo rechazados");
  });

  it("conserva los filtros activos en el enlace de la página siguiente", async () => {
    const html = await render(JEFATURA, "/admin/auditoria?resultado=rechazo&desde=2029-03-01");
    expect(html).toMatch(/href="\/admin\/auditoria\?[^"]*resultado=rechazo[^"]*pagina=2"/);
    expect(html).toMatch(/href="\/admin\/auditoria\?[^"]*desde=2029-03-01[^"]*pagina=2"/);
    expect(html).toMatch(/href="\/api\/admin\/auditoria\?[^"]*resultado=rechazo[^"]*formato=csv"/);
    expect(html).toContain("Exportar CSV");
    expect(adaptador.cargarAuditoria).toHaveBeenCalledWith(expect.anything(), {
      pagina: 1,
      tamano: 20,
      desde: "2029-03-01",
      resultado: "rechazo",
    });
  });

  it("marca la fecha inexistente con su error y no consulta la auditoría", async () => {
    const html = await render(JEFATURA, "/admin/auditoria?desde=2029-02-30");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Ingrese una fecha válida");
    expect(adaptador.cargarAuditoria).not.toHaveBeenCalled();
  });

  it("explica que ningún registro coincide cuando los filtros no devuelven filas", async () => {
    adaptador.cargarAuditoria.mockResolvedValue({ ok: true, filas: [], total: 0 });
    const html = await render(JEFATURA, "/admin/auditoria?resultado=exito");
    expect(html).toContain("Ningún registro coincide con los filtros");
    expect(html).not.toContain("Todavía no hay registros de auditoría");
  });

  it("muestra un aviso genérico si la consulta falla", async () => {
    adaptador.cargarAuditoria.mockResolvedValue({ ok: false });
    const html = await render(JEFATURA);
    expect(html).toContain("No se pudo cargar");
    expect(html).not.toContain("Operadora demo");
  });

  it("si falla la carga de usuarios, el listado sigue y el selector queda deshabilitado con aviso", async () => {
    adaptador.cargarActoresAuditoria.mockResolvedValue(null);
    const html = await render(JEFATURA, "/admin/auditoria?resultado=rechazo&usuario=550e8400-e29b-41d4-a716-44665544000a");
    expect(html).toMatch(/<select\b[^>]*id="filtro-usuario"[^>]*disabled/);
    expect(html).toContain('id="aviso-usuarios" role="alert"');
    expect(html).toContain('aria-describedby="aviso-usuarios"');
    expect(html).toContain('<input type="hidden" name="usuario" value="550e8400-e29b-41d4-a716-44665544000a"');
    expect(html).toContain("Registros de acceso");
    expect(html).not.toContain("No se pudo cargar la auditoría");
    expect(adaptador.cargarAuditoria).toHaveBeenCalledWith(expect.anything(), {
      pagina: 1,
      tamano: 20,
      resultado: "rechazo",
      usuario: "550e8400-e29b-41d4-a716-44665544000a",
    });
  });
});
