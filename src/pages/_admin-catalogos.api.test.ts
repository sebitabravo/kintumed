import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as agregarPost } from "./api/admin/catalogos/index";
import { POST as vigenciaPost } from "./api/admin/catalogos/[catalogo]/[id]/vigencia";

const ORIGEN = "http://localhost:4321";
const ADMIN = { id: "00000000-0000-4000-8000-00000000000a", rol: "admin", email: "admin@kintumed.test" };

const puertoMock = {
  leerUsuario: vi.fn(),
  registrarRechazo: vi.fn(),
  listarElementos: vi.fn(),
  listarOpciones: vi.fn(),
  agregarElemento: vi.fn(),
  cambiarVigencia: vi.fn(),
};

vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/admin-catalogos", () => ({ crearPuertoAdminCatalogos: vi.fn(() => puertoMock) }));

const contexto = (
  url: string,
  campos: Record<string, string>,
  parametros: Record<string, string> = {},
  opciones: { usuario?: unknown; origen?: string; mfa?: { aal: string | null; factorVerificado: boolean } } = {},
): APIContext => {
  const direccion = new URL(url, ORIGEN);
  return {
    url: direccion,
    params: parametros,
    request: new Request(direccion, {
      method: "POST",
      headers: { Origin: opciones.origen ?? ORIGEN },
      body: new URLSearchParams(campos),
    }),
    locals: {
      user: opciones.usuario === undefined ? ADMIN : opciones.usuario,
      mfa: opciones.mfa ?? { aal: "aal2", factorVerificado: true },
    },
    redirect: vi.fn(),
  } as unknown as APIContext;
};

const parametrosDe = (res: Response) => new URL(res.headers.get("Location") ?? "", ORIGEN).searchParams;

describe("administración de catálogos por formulario", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    puertoMock.leerUsuario.mockResolvedValue({ id: ADMIN.id, rol: "admin", activo: true });
    puertoMock.registrarRechazo.mockResolvedValue(undefined);
    puertoMock.agregarElemento.mockResolvedValue({ ok: true, id: 9 });
    puertoMock.cambiarVigencia.mockResolvedValue({ ok: true });
  });

  describe("POST /api/admin/catalogos", () => {
    const RECINTO = { catalogo: "recinto", codigo: "HCUM", nombre: "Hospital sintético", tipo: "hospital_red" };

    it("agrega el elemento y vuelve al catálogo con aviso elemento_agregado", async () => {
      const res = await agregarPost(contexto("/api/admin/catalogos", RECINTO));

      expect(res.status).toBe(303);
      expect(parametrosDe(res).get("catalogo")).toBe("recinto");
      expect(parametrosDe(res).get("aviso")).toBe("elemento_agregado");
      expect(puertoMock.agregarElemento).toHaveBeenCalledWith(
        ADMIN.id,
        "recinto",
        expect.objectContaining({ codigo: "HCUM", tipo: "hospital_red" }),
      );
    });

    it("rechaza un catálogo que no está en la lista blanca del CU-14", async () => {
      const res = await agregarPost(contexto("/api/admin/catalogos", { ...RECINTO, catalogo: "rol" }));

      expect(parametrosDe(res).get("aviso")).toBe("datos_invalidos");
      expect(puertoMock.agregarElemento).not.toHaveBeenCalled();
    });

    it("responde 403 si el origen no coincide", async () => {
      const res = await agregarPost(contexto("/api/admin/catalogos", RECINTO, {}, { origen: "https://ajeno.test" }));

      expect(res.status).toBe(403);
    });

    it("muestra el código elemento_duplicado que devuelve el servicio", async () => {
      puertoMock.agregarElemento.mockResolvedValue({ ok: false, codigo: "elemento_duplicado" });

      const res = await agregarPost(contexto("/api/admin/catalogos", RECINTO));

      expect(parametrosDe(res).get("aviso")).toBe("elemento_duplicado");
    });

    it("rechaza con 403 en el handler si el actor no es admin o falta aal2", async () => {
      const sinMfa = await agregarPost(
        contexto("/api/admin/catalogos", RECINTO, {}, { mfa: { aal: "aal1", factorVerificado: true } }),
      );
      expect(sinMfa.status).toBe(403);
      const otroRol = await agregarPost(
        contexto("/api/admin/catalogos", RECINTO, {}, { usuario: { ...ADMIN, rol: "operadora" } }),
      );
      expect(otroRol.status).toBe(403);
      expect(puertoMock.agregarElemento).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/admin/catalogos/[catalogo]/[id]/vigencia", () => {
    it("desactiva un elemento con vigente=false y vuelve con aviso vigencia_guardada", async () => {
      const res = await vigenciaPost(
        contexto("/api/admin/catalogos/movil/3/vigencia", { vigente: "false" }, { catalogo: "movil", id: "3" }),
      );

      expect(parametrosDe(res).get("aviso")).toBe("vigencia_guardada");
      expect(puertoMock.cambiarVigencia).toHaveBeenCalledWith(ADMIN.id, "movil", 3, false);
    });

    it("reactiva un elemento con vigente=true", async () => {
      await vigenciaPost(contexto("/x", { vigente: "true" }, { catalogo: "base", id: "2" }));

      expect(puertoMock.cambiarVigencia).toHaveBeenCalledWith(ADMIN.id, "base", 2, true);
    });

    it("rechaza un valor de vigente ajeno a true o false", async () => {
      const res = await vigenciaPost(contexto("/x", { vigente: "quizas" }, { catalogo: "base", id: "2" }));

      expect(parametrosDe(res).get("aviso")).toBe("datos_invalidos");
      expect(puertoMock.cambiarVigencia).not.toHaveBeenCalled();
    });

    it("rechaza un id que no es entero positivo", async () => {
      const res = await vigenciaPost(contexto("/x", { vigente: "false" }, { catalogo: "base", id: "abc" }));

      expect(parametrosDe(res).get("aviso")).toBe("datos_invalidos");
    });

    it("muestra elemento_no_encontrado cuando el servicio no encuentra la fila", async () => {
      puertoMock.cambiarVigencia.mockResolvedValue({ ok: false, codigo: "elemento_no_encontrado" });

      const res = await vigenciaPost(contexto("/x", { vigente: "false" }, { catalogo: "base", id: "99" }));

      expect(parametrosDe(res).get("aviso")).toBe("elemento_no_encontrado");
    });
  });
});
