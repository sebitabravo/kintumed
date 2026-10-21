import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  agregarElementoCatalogo,
  cambiarVigenciaElemento,
  listarCatalogo,
  opcionesDeReferencia,
  type PuertoAdminCatalogos,
} from "./servicio-catalogos";
import type { FilaUsuario } from "./servicio-usuarios";

const ADMIN_ID = "00000000-0000-4000-8000-00000000000a";
const OPERADORA_ID = "00000000-0000-4000-8000-00000000000b";
const RECINTO = { codigo: "HHHA", nombre: "Hospital sintético", tipo: "hospital_red" };

const filas: Record<string, FilaUsuario> = {
  [ADMIN_ID]: { id: ADMIN_ID, rol: "admin", activo: true },
  [OPERADORA_ID]: { id: OPERADORA_ID, rol: "operadora", activo: true },
};

const crearPuerto = (sobrescribe: Partial<PuertoAdminCatalogos> = {}) => {
  const puerto = {
    leerUsuario: vi.fn(async (id: string) => filas[id] ?? null),
    registrarRechazo: vi.fn(async () => undefined),
    listarElementos: vi.fn(async () => ({ filas: [{ id: 1, codigo: "HHHA", vigente: true }], total: 1, tamanoPagina: 50 })),
    listarOpciones: vi.fn(async () => [{ id: 1, etiqueta: "ATS" }]),
    agregarElemento: vi.fn(async () => ({ ok: true as const, id: 7 })),
    cambiarVigencia: vi.fn(async () => ({ ok: true as const })),
    ...sobrescribe,
  };
  return puerto as typeof puerto & PuertoAdminCatalogos;
};

describe("agregarElementoCatalogo", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("agrega un elemento válido y devuelve su id", async () => {
    const puerto = crearPuerto();

    const res = await agregarElementoCatalogo(puerto, ADMIN_ID, "recinto", RECINTO);

    expect(res).toEqual({ ok: true, valor: { id: 7 } });
    expect(puerto.agregarElemento).toHaveBeenCalledWith(ADMIN_ID, "recinto", expect.objectContaining({ codigo: "HHHA" }));
  });

  it("responde 422 y audita el rechazo si el formulario no valida", async () => {
    const puerto = crearPuerto();

    const res = await agregarElementoCatalogo(puerto, ADMIN_ID, "recinto", { ...RECINTO, tipo: "farmacia" });

    expect(res).toEqual({ ok: false, estado: 422, codigo: "datos_invalidos" });
    expect(puerto.agregarElemento).not.toHaveBeenCalled();
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "catalogo_agregar", "catalogo:recinto");
  });

  it("responde 409 si el código ya existe", async () => {
    const puerto = crearPuerto({
      agregarElemento: vi.fn(async () => ({ ok: false as const, codigo: "elemento_duplicado" })),
    });

    const res = await agregarElementoCatalogo(puerto, ADMIN_ID, "recinto", RECINTO);

    expect(res).toEqual({ ok: false, estado: 409, codigo: "elemento_duplicado" });
  });

  it("no agrega nada a un actor que no es admin", async () => {
    const puerto = crearPuerto();

    const res = await agregarElementoCatalogo(puerto, OPERADORA_ID, "recinto", RECINTO);

    expect(res).toEqual({ ok: false, estado: 403, codigo: "rol_no_autorizado" });
    expect(puerto.agregarElemento).not.toHaveBeenCalled();
  });
});

describe("cambiarVigenciaElemento", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("desactiva un elemento sin borrarlo", async () => {
    const puerto = crearPuerto();

    const res = await cambiarVigenciaElemento(puerto, ADMIN_ID, "movil", 3, false);

    expect(res).toEqual({ ok: true, valor: undefined });
    expect(puerto.cambiarVigencia).toHaveBeenCalledWith(ADMIN_ID, "movil", 3, false);
  });

  it("responde 404 y audita si el elemento no existe", async () => {
    const puerto = crearPuerto({
      cambiarVigencia: vi.fn(async () => ({ ok: false as const, codigo: "elemento_no_encontrado" })),
    });

    const res = await cambiarVigenciaElemento(puerto, ADMIN_ID, "base", 99, false);

    expect(res).toEqual({ ok: false, estado: 404, codigo: "elemento_no_encontrado" });
    expect(puerto.registrarRechazo).toHaveBeenCalledWith(ADMIN_ID, "catalogo_vigencia", "base:99");
  });
});

describe("listarCatalogo y opcionesDeReferencia", () => {
  it("lista la página de un catálogo a un admin vigente", async () => {
    const res = await listarCatalogo(crearPuerto(), ADMIN_ID, "recinto", 1);

    expect(res.ok).toBe(true);
  });

  it("no lista a un actor que no es admin", async () => {
    const res = await listarCatalogo(crearPuerto(), OPERADORA_ID, "recinto", 1);

    expect(res).toEqual({ ok: false, estado: 403, codigo: "rol_no_autorizado" });
  });

  it("devuelve opciones de referencia solo a un admin", async () => {
    const puerto = crearPuerto();

    expect(await opcionesDeReferencia(puerto, ADMIN_ID, "tipo_movil")).toEqual({
      ok: true,
      valor: [{ id: 1, etiqueta: "ATS" }],
    });
    expect((await opcionesDeReferencia(puerto, OPERADORA_ID, "base")).ok).toBe(false);
  });
});
