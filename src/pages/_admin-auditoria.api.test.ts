import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as auditoriaGet } from "./api/admin/auditoria";
import { MENSAJES_ERROR_AUDITORIA } from "@/lib/supabase/auditoria";

// KIN-029 (RF-17, CU-15): la consulta de auditoría solo la ve Jefatura y Administrador, paginada y
// sin el payload de eventos. La validación es real (importOriginal); el adaptador de BD va mockeado.
const adaptador = vi.hoisted(() => ({
  cargarAuditoria: vi.fn(),
}));

vi.mock("@/lib/supabase/auditoria", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/auditoria")>();
  return { ...actual, cargarAuditoria: adaptador.cargarAuditoria };
});

const FILA = {
  id: 42,
  accion: "acceso_denegado",
  recurso: "/admin",
  resultado: "rechazo",
  ocurridoEn: "2026-01-01T12:00:00.000Z",
  actor: { nombreVisible: "Jefatura demo" },
};

const crearContexto = (
  opciones: { usuario?: { id: string; rol: string } | null; ruta?: string; origen?: string } = {},
) => {
  const url = new URL(`http://localhost:4321${opciones.ruta ?? "/api/admin/auditoria"}`);
  const headers: Record<string, string> = {};
  if (opciones.origen) headers.Origin = opciones.origen;
  return {
    url,
    request: new Request(url, { headers }),
    locals: {
      user: opciones.usuario === undefined ? { id: "u1", rol: "admin" } : opciones.usuario,
      supabase: { from: vi.fn() },
    },
  } as unknown as APIContext;
};

describe("GET /api/admin/auditoria", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarAuditoria.mockResolvedValue({ ok: true, filas: [], total: 0 });
  });

  it("devuelve la página con la misma forma de respuesta que la bandeja y sin caché", async () => {
    adaptador.cargarAuditoria.mockResolvedValue({ ok: true, filas: [FILA], total: 25 });
    const respuesta = await auditoriaGet(crearContexto({ ruta: "/api/admin/auditoria?pagina=2&tamano=10" }));
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({
      filas: [FILA],
      total: 25,
      pagina: 2,
      tamanoPagina: 10,
      paginas: 3,
    });
    expect(respuesta.headers.get("Cache-Control")).toContain("no-store");
    expect(adaptador.cargarAuditoria).toHaveBeenCalledWith(expect.anything(), { pagina: 2, tamano: 10 });
  });

  it("aplica los valores por defecto de página y tamaño", async () => {
    const respuesta = await auditoriaGet(crearContexto());
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo).toMatchObject({ pagina: 1, tamanoPagina: 20, paginas: 1, total: 0 });
    expect(adaptador.cargarAuditoria).toHaveBeenCalledWith(expect.anything(), { pagina: 1, tamano: 20 });
  });

  it("rechaza tamaños fuera del rango acotado y páginas inválidas", async () => {
    const porTamano = await auditoriaGet(crearContexto({ ruta: "/api/admin/auditoria?tamano=7" }));
    expect(porTamano.status).toBe(400);
    expect(await porTamano.json()).toMatchObject({
      error: "filtros_invalidos",
      campos: [{ campo: "tamano", mensaje: MENSAJES_ERROR_AUDITORIA.tamano }],
    });

    const porPagina = await auditoriaGet(crearContexto({ ruta: "/api/admin/auditoria?pagina=0" }));
    expect(porPagina.status).toBe(400);
    expect(await porPagina.json()).toMatchObject({
      error: "filtros_invalidos",
      campos: [{ campo: "pagina", mensaje: MENSAJES_ERROR_AUDITORIA.pagina }],
    });

    expect(adaptador.cargarAuditoria).not.toHaveBeenCalled();
  });

  it("responde 401 sin sesión y 403 para todo rol fuera de Jefatura y Administrador", async () => {
    expect((await auditoriaGet(crearContexto({ usuario: null }))).status).toBe(401);
    for (const rol of ["tripulacion", "operadora", "gestor_cama", "auditor"]) {
      const respuesta = await auditoriaGet(crearContexto({ usuario: { id: "u1", rol } }));
      expect(respuesta.status).toBe(403);
      expect(await respuesta.json()).toEqual({ error: "rol_no_autorizado" });
    }
    expect(adaptador.cargarAuditoria).not.toHaveBeenCalled();
  });

  it("deja pasar a Jefatura y Administrador", async () => {
    for (const rol of ["jefatura", "admin"]) {
      const respuesta = await auditoriaGet(crearContexto({ usuario: { id: "u1", rol } }));
      expect(respuesta.status).toBe(200);
    }
    expect(adaptador.cargarAuditoria).toHaveBeenCalledTimes(2);
  });

  it("responde 403 por origen inválido antes de consultar", async () => {
    const respuesta = await auditoriaGet(crearContexto({ origen: "https://evil.example" }));
    expect(respuesta.status).toBe(403);
    expect(adaptador.cargarAuditoria).not.toHaveBeenCalled();
  });

  it("expone solo metadatos de acceso, nunca el payload de eventos", async () => {
    adaptador.cargarAuditoria.mockResolvedValue({
      ok: true,
      filas: [
        FILA,
        { ...FILA, id: 43, accion: "login", resultado: "exito", actor: null },
      ],
      total: 2,
    });
    const respuesta = await auditoriaGet(crearContexto());
    const texto = JSON.stringify(await respuesta.json());
    expect(texto).not.toContain("payload");
    for (const clave of ["id", "accion", "recurso", "resultado", "ocurridoEn", "actor"]) {
      expect(texto).toContain(`"${clave}"`);
    }
    expect(adaptador.cargarAuditoria).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ pagina: 1, tamano: 20 }),
    );
  });

  it("pasa los filtros validados a la consulta y mantiene la página pedida", async () => {
    adaptador.cargarAuditoria.mockResolvedValue({ ok: true, filas: [], total: 0 });
    const ruta =
      "/api/admin/auditoria?usuario=00000000-0000-4000-8000-000000000001&desde=2029-03-01" +
      "&hasta=2029-03-10&resultado=rechazo&pagina=2";
    const respuesta = await auditoriaGet(crearContexto({ ruta }));
    expect(respuesta.status).toBe(200);
    expect(adaptador.cargarAuditoria).toHaveBeenCalledWith(expect.anything(), {
      pagina: 2,
      tamano: 20,
      usuario: "00000000-0000-4000-8000-000000000001",
      desde: "2029-03-01",
      hasta: "2029-03-10",
      resultado: "rechazo",
    });
  });

  it("responde 400 con el campo de fecha inexistente y no consulta", async () => {
    const respuesta = await auditoriaGet(crearContexto({ ruta: "/api/admin/auditoria?desde=2029-02-30" }));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ error: "filtros_invalidos", campos: [{ campo: "desde" }] });
    expect(adaptador.cargarAuditoria).not.toHaveBeenCalled();
  });

  it("devuelve 500 genérico si falla la base", async () => {
    adaptador.cargarAuditoria.mockResolvedValue({ ok: false });
    const respuesta = await auditoriaGet(crearContexto());
    expect(respuesta.status).toBe(500);
    expect(await respuesta.json()).toEqual({ error: "error_interno" });
  });
});
