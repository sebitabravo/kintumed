import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const puertos = vi.hoisted(() => ({
  usuarios: {
    leerUsuario: vi.fn(),
    listarUsuarios: vi.fn(),
  },
  catalogos: {
    leerUsuario: vi.fn(),
    listarElementos: vi.fn(),
    listarOpciones: vi.fn(),
  },
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/admin-usuarios", () => ({ crearPuertoAdminUsuarios: vi.fn(() => puertos.usuarios) }));
vi.mock("@/lib/supabase/admin-catalogos", () => ({ crearPuertoAdminCatalogos: vi.fn(() => puertos.catalogos) }));

import CatalogosPage from "./catalogos.astro";
import UsuariosPage from "./usuarios.astro";

// Los códigos de ?aviso vienen de la URL: un nombre heredado de Object.prototype no debe producir un aviso vacío.
const ADMIN = { id: "550e8400-e29b-41d4-a716-44665544000a", rol: "admin", email: "admin@kintumed.local" };
const CUENTAS = {
  filas: [
    {
      id: "550e8400-e29b-41d4-a716-44665544000b",
      nombreVisible: "Operadora demo",
      correo: "operadora@kintumed.local",
      rol: "operadora",
      activo: true,
    },
  ],
  total: 1,
  tamanoPagina: 20,
};
const CLAVES = {
  filas: [{ id: 1, descripcion: "Clave demo alfa", tipo: "hospital_red", requiere_cama: true, vigente: true }],
  total: 1,
  tamanoPagina: 20,
};

const CODIGOS_HEREDADOS = ["constructor", "__proto__", "toString", "hasOwnProperty"];

describe("avisos de administración desde ?aviso=", () => {
  let container: AstroContainer;

  beforeAll(async () => {
    container = await AstroContainer.create();
    container.addServerRenderer({ renderer: preactRenderer });
    container.addClientRenderer({ name: "@astrojs/preact", entrypoint: "@astrojs/preact/client.js" });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    puertos.usuarios.leerUsuario.mockResolvedValue({ id: ADMIN.id, rol: "admin", activo: true });
    puertos.usuarios.listarUsuarios.mockResolvedValue(CUENTAS);
    puertos.catalogos.leerUsuario.mockResolvedValue({ id: ADMIN.id, rol: "admin", activo: true });
    puertos.catalogos.listarElementos.mockResolvedValue(CLAVES);
    puertos.catalogos.listarOpciones.mockResolvedValue([{ id: 7, etiqueta: "Tipo demo" }]);
  });

  const render = (pagina: typeof UsuariosPage, ruta: string, query = "") =>
    container.renderToString(pagina, {
      request: new Request(`http://localhost:4321${ruta}${query}`),
      locals: { supabase: {}, user: ADMIN } as unknown as App.Locals,
    });

  const contarAvisos = (html: string) => (html.match(/role="(status|alert)"/g) ?? []).length;

  describe.each([
    ["usuarios", UsuariosPage, "/admin/usuarios"],
    ["catálogos", CatalogosPage, "/admin/catalogos"],
  ])("página de %s", (_nombre, pagina, ruta) => {
    it.each(CODIGOS_HEREDADOS)("no renderiza aviso para ?aviso=%s", async (codigo) => {
      const base = await render(pagina, ruta);
      const html = await render(pagina, ruta, `?aviso=${codigo}`);

      expect(contarAvisos(html)).toBe(contarAvisos(base));
    });

    it("muestra en español el aviso cuerpo_demasiado_grande", async () => {
      const html = await render(pagina, ruta, "?aviso=cuerpo_demasiado_grande");

      expect(html).toContain("supera el tamaño permitido");
    });
  });
});
