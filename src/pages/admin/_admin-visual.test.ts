import { experimental_AstroContainer as AstroContainer } from "astro/container";
import preactRenderer from "@astrojs/preact/server.js";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Port visual Hanami (T7/S2 y S4, D-112): estructura y vocabulario publicado, sin cambios de
// comportamiento. Los asserts de datos y reglas de negocio siguen en src/pages/_admin-usuarios.api.test.ts
// y src/pages/_admin-catalogos.api.test.ts.

const puertos = vi.hoisted(() => ({
  usuarios: {
    leerUsuario: vi.fn(),
    crearCuentaAuth: vi.fn(),
    eliminarCuentaAuth: vi.fn(),
    registrarUsuario: vi.fn(),
    cambiarUsuario: vi.fn(),
    revocarSesiones: vi.fn(),
    registrarRechazo: vi.fn(),
    listarUsuarios: vi.fn(),
  },
  catalogos: {
    leerUsuario: vi.fn(),
    registrarRechazo: vi.fn(),
    listarElementos: vi.fn(),
    listarOpciones: vi.fn(),
    agregarElemento: vi.fn(),
    cambiarVigencia: vi.fn(),
  },
}));

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/admin-usuarios", () => ({ crearPuertoAdminUsuarios: vi.fn(() => puertos.usuarios) }));
vi.mock("@/lib/supabase/admin-catalogos", () => ({ crearPuertoAdminCatalogos: vi.fn(() => puertos.catalogos) }));

import AdminIndexPage from "./index.astro";
import UsuariosPage from "./usuarios.astro";
import CatalogosPage from "./catalogos.astro";

const ADMIN = { id: "550e8400-e29b-41d4-a716-44665544000a", rol: "admin", email: "admin@kintumed.local" };

const CUENTAS = {
  filas: [
    { id: "550e8400-e29b-41d4-a716-44665544000b", nombreVisible: "Operadora demo", correo: "operadora@kintumed.local", rol: "operadora", activo: true },
    { id: "550e8400-e29b-41d4-a716-44665544000c", nombreVisible: "Cuenta de auditoría", correo: null, rol: "auditor", activo: false },
  ],
  total: 2,
  tamanoPagina: 20,
};

const CLAVES = {
  filas: [
    { id: 1, descripcion: "Clave demo alfa", tipo: "hospital_red", requiere_cama: true, vigente: true },
    { id: 11, descripcion: "Clave demo histórica", tipo: "otro", requiere_cama: false, vigente: false },
  ],
  total: 2,
  tamanoPagina: 20,
};

describe("port visual Hanami de administración (T7)", () => {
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

  const render = (pagina: typeof AdminIndexPage, query = "") =>
    container.renderToString(pagina, {
      request: new Request(`http://localhost:4321${query}`),
      locals: { supabase: {}, user: ADMIN } as unknown as App.Locals,
    });

  it("la entrada de las tres vistas se escalona en bloques Hanami (S4)", async () => {
    const inicio = await render(AdminIndexPage);
    const usuarios = await render(UsuariosPage, "/admin/usuarios");
    const catalogos = await render(CatalogosPage, "/admin/catalogos");

    for (const html of [inicio, usuarios, catalogos]) {
      expect(html).toContain('class="bloque bloque-3"');
      expect(html).toContain("bloque bloque-4");
    }
    expect(inicio).toContain("bloque bloque-5");
    expect(usuarios).toContain("bloque bloque-5");
    expect(catalogos).toContain("bloque bloque-5");
  });

  it("las tarjetas de acceso del inicio usan la tarjeta interactiva publicada (S4)", async () => {
    const html = await render(AdminIndexPage);

    expect(html).toContain("tarjeta-interactiva");
    expect((html.match(/tarjeta-interactiva/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(html).toContain("sombra-suave");
  });

  it("las tarjetas del inicio ocupan la misma altura aunque cambie la descripción", async () => {
    const html = await render(AdminIndexPage);
    const tarjetas = html.match(/<a[^>]*tarjeta-interactiva[^>]*>/g) ?? [];
    expect(tarjetas).toHaveLength(2);
    for (const tarjeta of tarjetas) expect(tarjeta).toContain("h-full");
  });

  it("la tabla de cuentas de usuarios es densa de 48 px con sombra suave y fila remarcada (S2)", async () => {
    const html = await render(UsuariosPage, "/admin/usuarios");
    const escritorio = (html.split('data-vista-adaptable="escritorio"')[1] ?? "").split(
      'data-vista-adaptable="movil"',
    )[0] ?? "";
    const movil = (html.split('data-vista-adaptable="movil"')[1] ?? "").split("</ul>")[0] ?? "";

    expect(escritorio).toContain("sombra-suave");
    expect(escritorio).toContain("h-12 align-middle");
    expect(escritorio).toContain("hover:bg-brand-soft");
    expect(movil).not.toContain("transition-colors hover:bg-brand-soft");
    expect(html).toContain("tabular-nums");
  });

  it("los formularios de usuarios y catálogos usan CAMPO y ETIQUETA_CAMPO publicados (S2)", async () => {
    const usuarios = await render(UsuariosPage, "/admin/usuarios");
    const catalogos = await render(CatalogosPage, "/admin/catalogos");

    for (const html of [usuarios, catalogos]) {
      expect(html).toContain("min-h-11 w-full rounded-control border border-input-border");
      expect(html).toContain("text-label font-medium text-body");
    }
  });

  it("el contador de elementos usa cifras tabulares y la píldora de vigencia delimita con su acento (S2)", async () => {
    const catalogos = await render(CatalogosPage, "/admin/catalogos");

    expect(catalogos).toContain("tabular-nums");
    expect(catalogos).toContain("border-finished-accent");
    expect(catalogos).toContain("border-alert-accent");
  });

  it("los estados vacíos usan el vacío alineado a la izquierda publicado (S2)", async () => {
    puertos.usuarios.listarUsuarios.mockResolvedValue({ filas: [], total: 0, tamanoPagina: 20 });
    puertos.catalogos.listarElementos.mockResolvedValue({ filas: [], total: 0, tamanoPagina: 20 });

    const usuarios = await render(UsuariosPage, "/admin/usuarios");
    const catalogos = await render(CatalogosPage, "/admin/catalogos");

    for (const html of [usuarios, catalogos]) {
      expect(html).toContain("flex max-w-xl flex-col items-start");
    }
  });

  it("conserva exactamente los formularios, acciones y atributos de datos congelados", async () => {
    const inicio = await render(AdminIndexPage);
    const usuarios = await render(UsuariosPage, "/admin/usuarios");
    const catalogos = await render(CatalogosPage, "/admin/catalogos");

    expect(inicio).toContain('href="/admin/usuarios"');
    expect(inicio).toContain('href="/admin/catalogos"');
    expect(usuarios).toContain('action="/admin/usuarios/nueva"');
    expect(usuarios).toContain('action="/admin/usuarios/550e8400-e29b-41d4-a716-44665544000b/restablecer-clave"');
    expect(usuarios).toContain('action="/api/admin/usuarios/550e8400-e29b-41d4-a716-44665544000b/cambiar"');
    expect(usuarios).toContain('action="/api/admin/usuarios/550e8400-e29b-41d4-a716-44665544000b/revocar"');
    expect(catalogos).toContain('action="/api/admin/catalogos"');
    expect(catalogos).toContain('action="/api/admin/catalogos/clave_traslado/1/vigencia"');
    expect(catalogos).toContain('action="/api/admin/catalogos/clave_traslado/11/vigencia"');
    for (const html of [usuarios, catalogos]) {
      expect(html).toContain("data-astro-reload");
      expect(html).toContain("data-envio-spinner");
    }
  });

  it("separa la acción del identificador en el botón de vigencia", async () => {
    puertos.catalogos.listarElementos.mockResolvedValue({
      filas: [
        {
          id: 1,
          descripcion: "Traslado a otro centro hospitalario",
          tipo: "hospital_red",
          requiere_cama: true,
          vigente: true,
        },
        {
          id: 11,
          descripcion: "Traslado programado",
          tipo: "otro",
          requiere_cama: false,
          vigente: false,
        },
      ],
      total: 2,
      tamanoPagina: 20,
    });

    const html = await render(CatalogosPage, "/admin/catalogos");

    expect(html).not.toContain("DesactivarTraslado");
    expect(html).not.toContain("ReactivarTraslado");
    expect(html).toContain("Desactivar Traslado a otro centro hospitalario");
    expect(html).toContain("Reactivar Traslado programado");
  });

  it("explica por qué no se puede agregar un móvil sin bases vigentes", async () => {
    puertos.catalogos.listarOpciones.mockImplementation(async (tabla: "tipo_movil" | "base") =>
      tabla === "base" ? [] : [{ id: 1, etiqueta: "ATS · Transporte simple" }],
    );

    const html = await render(CatalogosPage, "/admin/catalogos?catalogo=movil");
    const selectorBase = html.match(/<select[^>]*id="alta-base_id"[^>]*>[\s\S]*?<\/select>/)?.[0] ?? "";
    const botonAgregar = html.match(/<button type="submit"[^>]*>[\s\S]*?Agregar elemento[\s\S]*?<\/button>/)?.[0] ?? "";

    expect(html).toContain("No se puede agregar un móvil hasta que haya una base vigente.");
    expect(html).toContain('href="/admin/catalogos?catalogo=base"');
    expect(selectorBase).toContain("disabled");
    expect(selectorBase).toContain("No hay bases vigentes");
    expect(botonAgregar).toContain("disabled");
  });
});
