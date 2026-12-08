import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as intentosCamaPost } from "./api/intentos-cama";

const INTENTO_VALIDO = {
  solicitudId: "00000000-0000-4000-8000-000000000001",
  recintoId: 7,
  resultado: "aceptada",
  receptorCargo: "Coordinadora de camas",
  servicioSalaCama: "UCI 4",
};
const GESTOR = { id: "usr-gc", rol: "gestor_cama", email: "gestor@kintumed.local" };

describe("POST /api/intentos-cama", () => {
  let mockRpc: ReturnType<typeof vi.fn>;

  const crearContexto = (
    opciones: { cuerpo?: unknown; cuerpoCrudo?: string; usuario?: unknown; origen?: string } = {},
  ): APIContext => {
    const url = new URL("http://localhost:4321/api/intentos-cama");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (opciones.origen) headers.Origin = opciones.origen;
    return {
      url,
      request: new Request(url, {
        method: "POST",
        headers,
        body: opciones.cuerpoCrudo ?? JSON.stringify(opciones.cuerpo ?? INTENTO_VALIDO),
      }),
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: { supabase: { rpc: mockRpc }, user: opciones.usuario === undefined ? GESTOR : opciones.usuario },
      redirect: vi.fn(),
    } as unknown as APIContext;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockRpc = vi.fn().mockResolvedValue({
      data: [{ intento_id: "attempt-1", estado: "programada" }],
      error: null,
    });
  });

  it("registra una aceptación con parámetros exactos y devuelve 201", async () => {
    const res = await intentosCamaPost(crearContexto());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, intentoId: "attempt-1", estado: "programada" });
    expect(mockRpc).toHaveBeenCalledWith("registrar_intento_cama", {
      p_solicitud_id: INTENTO_VALIDO.solicitudId,
      p_recinto_id: 7,
      p_resultado: "aceptada",
      p_receptor_cargo: "Coordinadora de camas",
      p_servicio_sala_cama: "UCI 4",
    });
  });

  it("registra un rechazo sin servicio de destino", async () => {
    mockRpc.mockResolvedValueOnce({ data: [{ intento_id: "attempt-2", estado: "en_gestion_cama" }], error: null });
    const res = await intentosCamaPost(
      crearContexto({ cuerpo: { ...INTENTO_VALIDO, resultado: "rechazada", servicioSalaCama: undefined } }),
    );
    expect(res.status).toBe(201);
    expect(mockRpc).toHaveBeenCalledWith(
      "registrar_intento_cama",
      expect.objectContaining({ p_servicio_sala_cama: null }),
    );
  });

  it("rechaza sesión, rol, origen, JSON y esquema sin invocar RPC", async () => {
    const casos = [
      [crearContexto({ usuario: null }), 401, "sesion_requerida"],
      [crearContexto({ usuario: { ...GESTOR, rol: "operadora" } }), 403, "rol_no_autorizado"],
      [crearContexto({ origen: "https://sitio-malicioso.com" }), 403, "origen_invalido"],
      [crearContexto({ cuerpoCrudo: "{ inválido" }), 400, "datos_invalidos"],
      [crearContexto({ cuerpo: { ...INTENTO_VALIDO, gestorId: "usr-gc" } }), 400, "datos_invalidos"],
    ] as const;
    for (const [contexto, status, codigo] of casos) {
      const res = await intentosCamaPost(contexto);
      expect(res.status).toBe(status);
      expect((await res.json()).error).toBe(codigo);
    }
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("bloquea nombres como PII sin invocar RPC", async () => {
    const res = await intentosCamaPost(
      crearContexto({ cuerpo: { ...INTENTO_VALIDO, receptorCargo: "nombre: Personal Sintético" } }),
    );
    expect(res.status).toBe(422);
    const cuerpo = await res.json();
    expect(cuerpo).toEqual({
      error: "posible_pii",
      hallazgos: [{ campo: "receptorCargo", tipo: "nombre" }],
    });
    expect(JSON.stringify(cuerpo)).not.toContain("Personal Sintético");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "42501", message: "x" }, 403, "rol_no_autorizado"],
    [{ code: "P0002", message: "x" }, 404, "solicitud_no_encontrada"],
    [{ code: "P0001", message: "estado_invalido" }, 409, "estado_invalido"],
    [{ code: "P0001", message: "receptor_requerido" }, 422, "receptor_requerido"],
    [{ code: "23503", message: "x" }, 422, "dato_invalido"],
    [{ code: "23505", message: "x" }, 409, "conflicto"],
    [{ code: "XX000", message: "secret" }, 500, "error_interno"],
  ])("traduce error RPC %o", async (error, status, codigo) => {
    mockRpc.mockResolvedValueOnce({ data: null, error });
    const res = await intentosCamaPost(crearContexto());
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: codigo });
  });

  it.each([null, [], [{ intento_id: 42, estado: "programada" }]])("rechaza respuesta RPC inválida %o", async (data) => {
    mockRpc.mockResolvedValueOnce({ data, error: null });
    const res = await intentosCamaPost(crearContexto());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "error_interno" });
  });
});
