import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as moviles } from "./api/solicitudes/despacho/moviles";

const SOLICITUD = "00000000-0000-4000-8000-000000000001";
const OPERADORA = { id: "usr-op", rol: "operadora", email: "operadora@kintumed.local" };
const TRIPULACION = { id: "usr-tr", rol: "tripulacion", email: "tripulacion@kintumed.local" };

describe("GET /api/solicitudes/despacho/moviles", () => {
  let mockRpc: ReturnType<typeof vi.fn>;

  const crearContexto = (opciones: { query?: string; usuario?: unknown; origin?: string } = {}): APIContext => {
    const url = new URL(`http://localhost:4321/api/solicitudes/despacho/moviles${opciones.query ?? ""}`);
    return {
      url,
      request: new Request(url, { method: "GET", headers: opciones.origin ? { Origin: opciones.origin } : {} }),
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: { supabase: { rpc: mockRpc }, user: opciones.usuario === undefined ? OPERADORA : opciones.usuario },
      redirect: vi.fn(),
    } as unknown as APIContext;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockRpc = vi.fn().mockResolvedValue({
      data: [{ movil_id: 30141, numero: "K14-01", tipo_codigo: "AVA", base_codigo: "B1", base_nombre: "Base 1" }],
      error: null,
    });
  });

  it("rechaza un origen externo con 403 antes de tocar sesión o RPC", async () => {
    const respuesta = await moviles(
      crearContexto({ query: `?solicitudId=${SOLICITUD}`, origin: "https://ajeno.invalid" }),
    );
    expect(respuesta.status).toBe(403);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rechaza una petición sin sesión con 401", async () => {
    const respuesta = await moviles(crearContexto({ query: `?solicitudId=${SOLICITUD}`, usuario: null }));
    expect(respuesta.status).toBe(401);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rechaza a un rol que no es operadora con 403", async () => {
    const respuesta = await moviles(crearContexto({ query: `?solicitudId=${SOLICITUD}`, usuario: TRIPULACION }));
    expect(respuesta.status).toBe(403);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each(["", "?solicitudId=no-es-uuid", "?otro=1"])("rechaza la query %j con 400 sin RPC", async (query) => {
    const respuesta = await moviles(crearContexto({ query }));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toEqual({ error: "datos_invalidos" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("llama a listar_moviles_compatibles y responde los móviles en camelCase", async () => {
    const respuesta = await moviles(crearContexto({ query: `?solicitudId=${SOLICITUD}` }));
    expect(mockRpc).toHaveBeenCalledWith("listar_moviles_compatibles", { p_solicitud_id: SOLICITUD });
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({
      moviles: [{ movilId: 30141, numero: "K14-01", tipoCodigo: "AVA", baseCodigo: "B1", baseNombre: "Base 1" }],
    });
  });

  it("responde una lista vacía cuando no hay móviles compatibles", async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    const respuesta = await moviles(crearContexto({ query: `?solicitudId=${SOLICITUD}` }));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ moviles: [] });
  });

  it("traduce estado_invalido de la RPC a 409", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "estado_invalido" } });
    const respuesta = await moviles(crearContexto({ query: `?solicitudId=${SOLICITUD}` }));
    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toEqual({ error: "estado_invalido" });
  });
});
