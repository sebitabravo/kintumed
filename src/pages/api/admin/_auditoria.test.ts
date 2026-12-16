import { beforeEach, describe, expect, it, vi } from "vitest";

const adaptador = vi.hoisted(() => ({
  cargarAuditoria: vi.fn(),
}));

vi.mock("@/lib/supabase/auditoria", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/auditoria")>();
  return {
    ...actual,
    cargarAuditoria: adaptador.cargarAuditoria,
  };
});

import { GET } from "./auditoria";

const JEFATURA = { id: "550e8400-e29b-41d4-a716-44665544000a", rol: "jefatura", email: "jefatura@kintumed.local" };
const OPERADORA = { id: "550e8400-e29b-41d4-a716-44665544000b", rol: "operadora", email: "operadora@kintumed.local" };

function contexto(ruta: string, user: typeof JEFATURA | typeof OPERADORA | null) {
  const url = new URL(`http://localhost:4321${ruta}`);
  return {
    request: new Request(url),
    url,
    locals: { supabase: {}, user },
  } as unknown as Parameters<typeof GET>[0];
}

describe("GET /api/admin/auditoria", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarAuditoria.mockResolvedValue({
      ok: true,
      total: 1,
      filas: [
        {
          id: 7,
          accion: "acceso_denegado",
          recurso: "=malicioso",
          resultado: "rechazo",
          ocurridoEn: "2026-01-01T12:00:00.000Z",
          actor: { nombreVisible: "Operadora demo" },
        },
      ],
    });
  });

  it("rechaza sin sesión o sin rol autorizado", async () => {
    expect((await GET(contexto("/api/admin/auditoria", null))).status).toBe(401);
    expect((await GET(contexto("/api/admin/auditoria", OPERADORA))).status).toBe(403);
  });

  it("devuelve JSON por defecto", async () => {
    const res = await GET(contexto("/api/admin/auditoria?resultado=rechazo", JEFATURA));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/json");
    const cuerpo = (await res.json()) as { total: number; filas: unknown[] };
    expect(cuerpo.total).toBe(1);
    expect(cuerpo.filas).toHaveLength(1);
  });

  it("exporta CSV con BOM UTF-8, cabeceras de descarga y neutralización de fórmulas con ?formato=csv", async () => {
    const res = await GET(contexto("/api/admin/auditoria?resultado=rechazo&formato=csv", JEFATURA));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="auditoria-accesos.csv"');
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    // Response.text() remueve el BOM UTF-8 según WHATWG; se verifica a nivel de bytes reales.
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const texto = new TextDecoder("utf-8").decode(bytes);
    expect(texto).toContain("Fecha y hora,Actor,Acción,Recurso,Resultado");
    expect(texto).toContain("Operadora demo,acceso_denegado,'=malicioso,Rechazado");
  });

  it("rechaza formatos no soportados y parámetros duplicados con 400", async () => {
    const res = await GET(contexto("/api/admin/auditoria?formato=xml", JEFATURA));
    expect(res.status).toBe(400);
    const hpp = await GET(contexto("/api/admin/auditoria?formato=json&formato=csv", JEFATURA));
    expect(hpp.status).toBe(400);
    expect(adaptador.cargarAuditoria).not.toHaveBeenCalled();
  });
});
