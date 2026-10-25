import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as despachoPost } from "./api/solicitudes/despacho";

const SOLICITUD = "00000000-0000-4000-8000-000000000001";
const MOVIL = 30141;
const TANGO = "00000000-0000-4000-8000-0000000003a1";
const CHARLY = "00000000-0000-4000-8000-0000000003a2";
const OPERADORA = { id: "usr-op", rol: "operadora", email: "operadora@kintumed.local" };
const TRIPULACION = { id: "usr-tr", rol: "tripulacion", email: "tripulacion@kintumed.local" };

const DESPACHO = {
  solicitudId: SOLICITUD,
  movilId: MOVIL,
  tripulacion: [
    { usuarioId: TANGO, funcion: "tango" },
    { usuarioId: CHARLY, funcion: "charly" },
  ],
};

describe("POST /api/solicitudes/despacho", () => {
  let mockRpc: ReturnType<typeof vi.fn>;

  const crearContexto = (opciones: { cuerpo?: unknown; cuerpoCrudo?: string; usuario?: unknown } = {}): APIContext => {
    const url = new URL("http://localhost:4321/api/solicitudes/despacho");
    return {
      url,
      request: new Request(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: opciones.cuerpoCrudo ?? JSON.stringify(opciones.cuerpo ?? DESPACHO),
      }),
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: { supabase: { rpc: mockRpc }, user: opciones.usuario === undefined ? OPERADORA : opciones.usuario },
      redirect: vi.fn(),
    } as unknown as APIContext;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockRpc = vi.fn().mockResolvedValue({ data: { id: "atencion-1", numero_fat: 10001 }, error: null });
  });

  it("rechaza una petición sin sesión con 401", async () => {
    const respuesta = await despachoPost(crearContexto({ usuario: null }));
    expect(respuesta.status).toBe(401);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rechaza a un rol que no es operadora con 403 y no llama a la RPC", async () => {
    const respuesta = await despachoPost(crearContexto({ usuario: TRIPULACION }));
    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ error: "rol_no_autorizado" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rechaza un cuerpo que no es JSON con 400", async () => {
    const respuesta = await despachoPost(crearContexto({ cuerpoCrudo: "{no-json" }));
    expect(respuesta.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rechaza una tripulación vacía con 400 y no llama a la RPC", async () => {
    const respuesta = await despachoPost(crearContexto({ cuerpo: { ...DESPACHO, tripulacion: [] } }));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toEqual({ error: "datos_invalidos" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("envía la tripulación a la RPC con las claves que espera la función", async () => {
    await despachoPost(crearContexto());
    expect(mockRpc).toHaveBeenCalledWith("despachar_solicitud", {
      p_solicitud_id: SOLICITUD,
      p_movil_id: MOVIL,
      p_tripulacion: [
        { usuario_id: TANGO, funcion: "tango" },
        { usuario_id: CHARLY, funcion: "charly" },
      ],
    });
  });

  it("responde 201 con el id y el número de FAT de la atención", async () => {
    const respuesta = await despachoPost(crearContexto());
    expect(respuesta.status).toBe(201);
    expect(await respuesta.json()).toEqual({ ok: true, atencion: { id: "atencion-1", numeroFat: 10001 } });
  });

  it("acepta la fila de la RPC envuelta en un arreglo", async () => {
    mockRpc.mockResolvedValue({ data: [{ id: "atencion-2", numero_fat: 10002 }], error: null });
    const respuesta = await despachoPost(crearContexto());
    expect(respuesta.status).toBe(201);
    expect(await respuesta.json()).toEqual({ ok: true, atencion: { id: "atencion-2", numeroFat: 10002 } });
  });

  it("responde 500 si la RPC no devuelve una atención", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    const respuesta = await despachoPost(crearContexto());
    expect(respuesta.status).toBe(500);
    expect(await respuesta.json()).toEqual({ error: "error_interno" });
  });

  it.each([
    [{ code: "P0001", message: "movil_no_disponible" }, 409, "movil_no_disponible"],
    [{ code: "42501", message: "rol_no_autorizado" }, 403, "rol_no_autorizado"],
    [{ code: "P0001", message: "dotacion_insuficiente" }, 422, "dotacion_insuficiente"],
    [{ code: "P0001", message: "dotacion_no_configurada" }, 500, "error_interno"],
  ])("traduce el error %j de la RPC a %i %s", async (error, status, codigo) => {
    mockRpc.mockResolvedValue({ data: null, error });
    const respuesta = await despachoPost(crearContexto());
    expect(respuesta.status).toBe(status);
    expect(await respuesta.json()).toEqual({ error: codigo });
  });
});
