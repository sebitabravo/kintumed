import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as suspensionesCamaPost } from "./api/suspensiones-cama";

const SUSPENSION_VALIDA = { solicitudId: "00000000-0000-4000-8000-000000000001" };
const GESTOR = { id: "usr-gc", rol: "gestor_cama", email: "gestor@kintumed.local" };

describe("POST /api/suspensiones-cama", () => {
  let mockRpc: ReturnType<typeof vi.fn>;

  const crearContexto = (
    opciones: { cuerpo?: unknown; cuerpoCrudo?: string; usuario?: unknown; origen?: string } = {},
  ): APIContext => {
    const url = new URL("http://localhost:4321/api/suspensiones-cama");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (opciones.origen) headers.Origin = opciones.origen;
    return {
      url,
      request: new Request(url, {
        method: "POST",
        headers,
        body: opciones.cuerpoCrudo ?? JSON.stringify(opciones.cuerpo ?? SUSPENSION_VALIDA),
      }),
      cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
      locals: { supabase: { rpc: mockRpc }, user: opciones.usuario === undefined ? GESTOR : opciones.usuario },
      redirect: vi.fn(),
    } as unknown as APIContext;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockRpc = vi.fn().mockResolvedValue({ data: [{ estado: "suspendida" }], error: null });
  });

  it("suspende por cupo con el parámetro exacto y devuelve 201", async () => {
    const res = await suspensionesCamaPost(crearContexto());

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, estado: "suspendida" });
    expect(mockRpc).toHaveBeenCalledWith("suspender_solicitud_por_cupo", {
      p_solicitud_id: SUSPENSION_VALIDA.solicitudId,
    });
  });

  it("responde 401 sin sesión y no llama a la base", async () => {
    const res = await suspensionesCamaPost(crearContexto({ usuario: null }));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "sesion_requerida" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each(["operadora", "tripulacion", "jefatura", "admin", "auditor"])(
    "responde 403 a %s y no llama a la base",
    async (rol) => {
      const res = await suspensionesCamaPost(crearContexto({ usuario: { ...GESTOR, rol } }));

      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "rol_no_autorizado" });
      expect(mockRpc).not.toHaveBeenCalled();
    },
  );

  it("responde 403 a un origen no permitido sin llamar a la base", async () => {
    const res = await suspensionesCamaPost(crearContexto({ origen: "https://evil.example" }));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "origen_invalido" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("responde 400 si el cuerpo no es JSON", async () => {
    const res = await suspensionesCamaPost(crearContexto({ cuerpoCrudo: "{no-json" }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "datos_invalidos" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rechaza un motivo enviado por el cliente: la suspensión por cupo no admite elegir motivo", async () => {
    const res = await suspensionesCamaPost(
      crearContexto({ cuerpo: { ...SUSPENSION_VALIDA, motivo: "clínico" } }),
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "datos_invalidos" });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "P0001", message: "sin_intentos" }, 422, "sin_intentos"],
    [{ code: "P0001", message: "estado_invalido" }, 409, "estado_invalido"],
    [{ code: "P0001", message: "clave_no_requiere_cama" }, 422, "clave_no_requiere_cama"],
    [{ code: "P0001", message: "secreto de base" }, 422, "dato_invalido"],
    [{ code: "P0002", message: "solicitud_no_encontrada" }, 404, "solicitud_no_encontrada"],
    [{ code: "P0002", message: "motivo_cupo_no_existe" }, 500, "error_interno"],
    [{ code: "42501", message: "rol_no_autorizado" }, 403, "rol_no_autorizado"],
    [{ code: "XX000", message: "secret" }, 500, "error_interno"],
  ])("traduce el error de la base %o a HTTP %i con %s", async (error, status, codigo) => {
    mockRpc.mockResolvedValueOnce({ data: null, error });

    const res = await suspensionesCamaPost(crearContexto());

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: codigo });
  });

  it("responde 500 si la base no devuelve el estado resultante", async () => {
    mockRpc.mockResolvedValueOnce({ data: [], error: null });

    const res = await suspensionesCamaPost(crearContexto());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "error_interno" });
  });
});
