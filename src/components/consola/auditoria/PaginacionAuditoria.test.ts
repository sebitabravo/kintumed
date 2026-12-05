import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import AuditoriaPage from "@/pages/admin/auditoria.astro";

const { cargarAuditoria, cargarActoresAuditoria } = vi.hoisted(() => ({
  cargarAuditoria: vi.fn(),
  cargarActoresAuditoria: vi.fn(async () => []),
}));
vi.mock("@/lib/supabase/auditoria", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/supabase/auditoria")>(),
  cargarAuditoria,
  cargarActoresAuditoria,
}));

const user = { id: "admin-demo", rol: "admin", email: "admin@kintumed.local" };

describe("paginación de /admin/auditoria", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  function render(pagina: number, tamano: number, cantidad: number, total: number) {
    const filas = Array.from({ length: cantidad }, (_, id) => ({
      id,
      accion: "lectura",
      recurso: "/admin",
      resultado: "exito",
      ocurridoEn: "2026-01-01T12:00:00.000Z",
      actor: null,
    }));
    cargarAuditoria.mockResolvedValue({ ok: true, filas, total });
    return container.renderToString(AuditoriaPage, {
      request: new Request(`http://localhost/admin/auditoria?pagina=${pagina}&tamano=${tamano}`),
      locals: { supabase: {}, user } as unknown as App.Locals,
    });
  }

  it.each([
    [1, 20, 20, 33, "Mostrando 1–20 de 33 registros"],
    [2, 20, 13, 33, "Mostrando 21–33 de 33 registros"],
    [2, 10, 1, 11, "Mostrando 11–11 de 11 registros"],
    [1, 20, 0, 0, "Mostrando 0–0 de 0 registros"],
    [3, 20, 0, 33, "Mostrando 0–0 de 33 registros"],
  ])("anuncia el rango de la página %d con tamaño %d, %d filas y %d registros", async (
    pagina, tamano, cantidad, total, esperado,
  ) => {
    cargarAuditoria.mockClear();
    const html = await render(pagina, tamano, cantidad, total);
    const rango = html.match(/<p[^>]*aria-live="polite"[^>]*>([^<]+)<\/p>/)?.[1]?.trim();

    expect(rango).toBe(esperado);
    expect(cargarAuditoria).toHaveBeenCalledExactlyOnceWith(expect.anything(), { pagina, tamano });
  });

  it("reserva el mismo alto en la primera y última página sin agregar filas a la tabla", async () => {
    for (const [pagina, cantidad] of [[1, 10], [2, 3]]) {
      const html = await render(pagina, 10, cantidad, 13);
      const region = html.match(/<div data-vista-adaptable="escritorio"[^>]*>/)?.[0];
      const cuerpo = html.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/)?.[1] ?? "";

      expect(region).toContain("h-(--alto-tabla)");
      expect(html).toContain("--alto-tabla:calc(11 * var(--spacing) * 12)");
      expect(cuerpo.match(/<tr\b/g)).toHaveLength(cantidad);
    }
  });

  it("no reserva filas adicionales si todos los registros caben en una página", async () => {
    const html = await render(1, 50, 3, 3);
    expect(html).toContain("--alto-tabla:calc(4 * var(--spacing) * 12)");
  });
});
